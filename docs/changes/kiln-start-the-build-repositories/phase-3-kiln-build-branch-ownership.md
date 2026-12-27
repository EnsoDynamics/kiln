# Phase 3: Protect branch ownership and resume setup

**Closed:** 2026-12-27

**Added by delivery audit:** 2026-12-27, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — “A Branch Name Already in Use”, “Starting the Build” and “What the Person Can Change”
**Model tier:** demanding — AC-TAKEN-02 and AC-TAKEN-03 require protecting existing work when branches change during review or setup (concurrent work and branch ownership).

## Summary

Keep each repository on the chosen base through setup and retry. Preserve existing branch work when a name becomes occupied, carry interrupted setup through to completion, and tell each implementation session which base applies.

## Acceptance criteria covered

AC-LIST-02 (completes it; owned by phase 1), AC-LIST-04 (completes it; owned by phase 1), AC-TAKEN-02 (completes it; owned by phase 1), AC-TAKEN-03 (completes it; owned by phase 1), AC-SETUP-02 (completes it; owned by phase 1), AC-SETUP-03 (completes it; owned by phase 1), AC-SETUP-04 (completes it; owned by phase 2)

## What the audit found missing

- **AC-LIST-02** At final review and during feedback, `build-setup.ts::setUpForBuild` and `settleUnfinishedSetup` can lose the evidence that Kiln already created a local feature branch on an existing-branch run. `repository-check.ts::entryRow` then presents its base as editable.
- **AC-LIST-04** The same lost setup state leaves `BranchSettings` and `engine.ts::changeLocationAtReview` offering Change on a remembered checkout where Kiln already made the branch.
- **AC-TAKEN-02** `TakenBranch` displays the command from `terminal-commands.ts::renameBranchCommand`. It guards only the old remote ref, so the push can reuse or fast-forward a destination that became occupied on origin after the check. When both copies exist and the destination became occupied locally, the command can rename origin before the local move fails, leaving the old name in the checkout.
- **AC-TAKEN-03** A feature ref at the saved base commit, or a worktree on that branch at the intended path, can be created by someone else between the press check and setup. `worktree-setup.ts::addEntryWorktree` accepts those matches as its own. It can also create the local name after another person has claimed it on origin. `undoEntry` and `build-setup.ts::settleUnfinishedSetup` can attribute unattempted or foreign setup to Kiln, including recording `createdBranch` from the planned commit when the worktree list failed.
- **AC-SETUP-02** `engine.ts::phasePromptValues` and `session/prompts.ts::phaseSessionPrompt` omit the chosen base from the ordinary and parallel single-worktree templates, including fresh Start again and Carry on sessions. Search `rg -n 'phaseSessionPrompt|freshSessionPrompt' src/engine/engine.ts src/session/prompts.ts` for all entry points. Done when no site the search returns fails.
- **AC-SETUP-03** Existing-mode recovery in `build-setup.ts::setUpForBuild` and `settleUnfinishedSetup` can drop the entry for a newly cut branch or a local ref made from origin before setup failed. If Kiln stops after a catch-up fast-forward and before `start-from.ts::catchUpRepository` records it, dropping the entry also loses the pending push and session notice. Retry can finish with a local-only catch-up still unpushed. If origin still holds an old tip, retry can push but loses the record of the earlier local move.
- **AC-SETUP-04** `existing-branch-setup.ts::setUpExistingBranch` skips the upstream writes on retry if the local ref was created before both writes finished. The catch-up retry above can omit the required push or first-session note. `start-from.ts::classifyBranch` can also refuse an absent branch solely because an earlier PRD still has a record of its name, even when neither the checkout nor origin has the branch to adopt.

## Phase dependencies

1 (final-review repository checks and setup), 2 (existing-branch setup and catch-up)
