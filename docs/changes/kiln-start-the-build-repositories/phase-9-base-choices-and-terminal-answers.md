# Phase 9: Use the chosen base branch everywhere, and say the same in the terminal

**Closed:** 2026-12-27
**Added by delivery audit:** 2026-12-27, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — “What the Person Can Change”, “Starting the Build”, “Permissions to Merge”, “Command Line” and “Integration Points”
**Model tier:** standard

## Summary

Keep the base branch the person chose when a session sets a repository up before the build, and tell the first build session everything Kiln did to an existing branch. Make the merge settings and the terminal say what is true, with a command that settles each need.

## Acceptance criteria covered

AC-LIST-02 (completes it; owned by phase 1), AC-LIST-03 (completes it; owned by phase 1), AC-SETUP-01 (completes it; owned by phase 1), AC-SETUP-02 (completes it; owned by phase 1), AC-SETUP-04 (completes it; owned by phase 2), AC-MERGE-01 (completes it; owned by phase 2), AC-MERGE-03 (completes it; owned by phase 2), AC-CLI-01 (completes it; owned by phase 2), AC-CLI-02 (completes it; owned by phase 2)

## What the audit found missing

- **AC-LIST-02, AC-SETUP-01, AC-SETUP-02** When a session adds a repository while feedback is worked in, Kiln cuts its branch from the default base and drops the one the person chose at the final review, without saying so. `engine.ts::addOne` uses `defaultBaseBranch` and never reads `reviewRepositories.chosenBase`. The design's “Unchanged” for `kiln add-repository` gives no reason to drop a choice, so that line changes too. Adding a repository during the build stays as it is.
- **AC-LIST-03** After such an addition the row still offers the base branch and **Change**, and a repository the plan doesn't name isn't listed, until the next check. `engine.ts::finishAdd` doesn't update `reviewRepositories`. The same goes for an addition that fails after git made the branch.
- **AC-LIST-03** The row can say the wrong thing about when its base was set. `baseSetAt` reads the entry's `kind`, which `engine.ts::addOne` changes to `added` after a press fixed the base, and `build-setup.ts::setUpForBuild` changes to `named` after a session fixed it.
- **AC-SETUP-04** The first build session isn't told of a branch Kiln brought up to date when that catch-up's push failed and feedback followed. `build-setup.ts::stop` drops the entry, so `engine.ts::hasPromptAdditions` finds none and lets the feedback session use up the message.
- **AC-SETUP-04** The first build session isn't told of uncommitted files in a worktree git finished on a branch Kiln cut in a setup that stopped, though the page counts them. `build-setup.ts::setUpForBuild` reads `row.preview` and not `row.cut.worktree`.
- **AC-SETUP-04** **Start the build** doesn't pause on a branch that changed when a check in between couldn't reach the repository's name. `review-repositories.ts::remember` keeps what was last seen only for a row found by its address, and that row has none.
- **AC-MERGE-01** After feedback sends the work back to an earlier stage, one of two repositories with the same short name is left out of both merge questions and the lines under those settings, when one is named by a folder that has gone. `engine.ts::mergeBranches` skips a row whose label is already listed, and `notSetUp` gives the missing one no short name to tell them apart by.
- **AC-MERGE-03** The line under **Allow early merges** can blame an old base change after the person turned the setting off by hand. `engine.ts::authorizeDevelopmentTarget`, which allows early merges at a stop, doesn't clear `earlyMergesEndedBy` as `requestEarlyMerges` and `chooseEarlyMerges` do.
- **AC-CLI-01** For an existing branch that shares no history with its base, `kiln status` gives `check-again`, or no command during feedback, where choosing another base branch is what settles it. `src/control/review-repositories.ts::reviewFacts` gives the `settings` command only for a `base` need.
- **AC-CLI-01** `kiln status --json` gives an empty `needs` for a repository not read yet when an earlier check has finished. `reviewFacts` looks at whether any check has finished, not at the row's `unread` mark.
- **AC-CLI-01** When the PRD's worktree goes missing during feedback and comes back, `kiln status` keeps the needs read while it was gone. `engine.ts::leaveFolderMissing` checks again only at the final review, and `runBranchStart` not at all.
- **AC-CLI-02** `kiln settings --repository … --base-branch …` says the plan names no such repository when Kiln just hasn't read the repositories yet, where the page says so and asks to try again. The `settings` case in `engine.ts` looks only at rows already read.
- **AC-CLI-02** When a base change ends early merges for one repository, the terminal prints “Allow early merges ended.” though they stay on for the others, and doesn't name the repository (`src/control/waiver-facts.ts::receiptLines`).
- **AC-CLI-02** While the home screen is exiting after the current step, the refusal of `kiln start-build` leaves that out, though the start card lists it beside what each repository needs. `engine.ts::controlsNow` builds the refusal without `exitHoldReason`.

## Carried forward from Phase 8

- **AC-CLI-01, already built:** `reviewFacts` now gives `needs` as null for a row marked `unread`, also after an earlier check has finished. `final-review-build.integration.test.ts` proves it in "lists what the plan comes to name before a check has read it".
- **AC-CLI-01, partly built:** `engine.ts::runBranchStart` now checks when the final review comes back. Neither it nor `leaveFolderMissing` checks during feedback yet.
- A base choice from the terminal and an accepted answer now give up control before their check (`engine.ts::letOthersIn`), so the outcome is saved first. Any line added to such a receipt has to be there before that save.
- An entry a stopped setup left is dropped once the checkout found lacks its branch (`review-repositories.ts::followCheckouts` at the final review, `engine.ts::forgetLostEntries` before a start). A change to when a base branch is fixed has to keep that.
- **Known failures, verified 2026-12-27:** two "a held instruction" tests in `stop-waiting.integration.test.ts` can fail with a `busy` refusal. They fail the same way on the code this phase started from. The first also does on the commit this branch was cut from (8c75b47c), 4 runs in 6, so they predate this PRD.

## Phase dependencies

6 (stopped setups and what was last seen), 7 (the merge lines and the terminal's facts), 8 (the `unread` mark on an answered row, and the check when a missing folder comes back)
