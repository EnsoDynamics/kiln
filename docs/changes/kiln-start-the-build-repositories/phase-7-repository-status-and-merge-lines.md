# Phase 7: Keep the start card, merge settings and terminal status true in every state

**Closed:** 2026-12-27

**Added by delivery audit:** 2026-12-27, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — “The Start Card”, “Permissions to Merge” and “Command Line”
**Model tier:** standard

## Summary

Make what Kiln says about the repositories match what it has read, at both starts, in the browser and in the terminal. Name the repository and branch that ended or would be covered by a permission to merge.

## Acceptance criteria covered

AC-CARD-01 (completes it; owned by phase 1), AC-MERGE-01 (completes it; owned by phase 2), AC-MERGE-02 (completes it; owned by phase 2), AC-MERGE-03 (completes it; owned by phase 2), AC-SAME-01 (completes it; owned by phase 2), AC-CLI-01 (completes it; owned by phase 2), AC-CLI-02 (completes it; owned by phase 2)

## What the audit found missing

- **AC-CARD-01** `start-card.ts::repositoriesStand` guesses from a blank base and no needs that a row is being read, so rows never read give a false line in both directions. The rows come from `repository-check.ts::unreadRepositories` when Kiln is opened again on a plan it can't read, or during feedback before a check has finished. With a blank base the line stays at “Checking N repositories…” with no check running; with every base saved it says “All N start from develop” although nothing was read. The “never read yet” case in `start-card.test.ts` pins the guess.
- **AC-SAME-01** Before a start from finished documents, the same line stays at “Checking N repositories…” after **Check again** when another start check fails while Kiln can't find a repository. `snapshot.ts::repositoryRows` leaves out the question while `engine.resetCheckFailing`, which leaves the row with no base and no need. AC-ASK-01 of Kiln Find Repositories Anywhere holds back the question, not the line's count or the need's link. That PRD's technical design goes further (“says nothing about questions”, §Asking Before Start), so its sentence is replaced in part.
- **AC-SAME-01** On an existing branch whose plan can't be read, most plainly when no origin answers, the other repositories' `origin` and `base` needs aren't said. `start-from.ts::existingBranchPreview` deletes `baseProblem` for each repository in `unsure`, and `engine.ts::existingBranchFields` skips them; one with no saved base also leaves the line at “Checking N repositories…”. The technical design makes each such origin that repository's own need, with no exception; `start-from-branch.integration.test.ts` pins the present behavior.
- **AC-SAME-01** A missing folder's row can give another repository's reason and lose its link. `snapshot.ts::repositoryRows` finds the reason with `startCheckFailures.find(line => line.includes(name))`, which also matches a longer name, a phase file's name or the parent path, and `start-card.ts::startHolds` then drops the repeated text.
- **AC-SAME-01** The question comes without the clone command when a press of Start, or **Change** on an answer whose folder has gone, is what finds the repository missing. `engine.ts::start` returns after `resolveNamesNow`, and `changeRepositoryLocation` ends, without `runFieldChecks`, the only place that fills `startClones`.
- **AC-SAME-01** A repository found by an answer given while a check is running is never read: `engine.ts::checkBase`, called by `locateRepository`, does nothing while `fieldChecksRunning > 0`, and the running check took its list earlier. The row keeps no base, branches or need, and the line stays at “Checking N repositories…”.
- **AC-SAME-01** For a PRD's repository an earlier Start set up, `worktree-setup.ts::checkFields` hides an unreachable origin (`errors.baseBranch ??= unread`) when the PRD's documents also differ.
- **AC-MERGE-01** Both merge questions, and the lines under those settings, leave out a base branch Kiln still has saved when the plan's name for that repository reaches nothing, such as a named folder moved away or a checkout git can't read. `repository-check.ts::listRepositories` (its `problem` rows) and the last line of `engine.ts::mergeBranches` give it no branch. A Yes given then covers the saved branch once the folder is back, though the question never named it.
- **AC-MERGE-02**, **AC-MERGE-03** The line that says which change ended a permission reads “This PRD now merges into main” when another repository's base changed. `snapshot.ts::buildSnapshot`, in its `endedBy` loop for both rows, names the repository only when more than one row is listed now. Feedback that sends the work back to an earlier stage, or that takes the repository off the plan, leaves one.
- **AC-MERGE-03** After a base change ended early merges for one repository and others kept theirs, turning **Allow early merges** off by hand shows the line that blames the base change. `engine.ts::endMergePermissions` saves `earlyMergesEndedBy` while permissions remain, and `chooseEarlyMerges(false)` and `requestEarlyMerges(false)` don't clear it. The PRD's Design to Build has that line say which change turned the setting off.
- **AC-CLI-01** After Kiln is opened again while feedback is worked in and no page connects, `kiln status` can't say what any repository needs. The engine's constructor starts the opening check only at `buildStage === "review"`, and `check-again` isn't available then. `control/review-repositories.ts::reviewFacts` and `reviewText` give the false line above and nothing that says the repositories weren't checked.
- **AC-CLI-01** While a feedback session is stopped and needs the person, status gives `kiln check-again` as the command that settles a repository's need, but that command rechecks the session's stop. `reviewFacts::next` asks only whether the control is available. The technical design gives no command for those needs while feedback is worked in.
- **AC-CLI-02** `kiln start-build` can be refused with fewer reasons than the card lists. In `engine.ts::controlsNow`, a plan that can't be read replaces the other start problems (`problem === undefined ? this.finalStartProblems : [problem]`), while `snapshot.ts` lists both.

## Phase dependencies

6 (what the check reads and when, which these lines report), 4 (merge questions and their branches), 5 (terminal status)
