# Phase 5: Show complete repository information before building

**Closed:** 2026-12-27

**Added by delivery audit:** 2026-12-27, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — “The Repository Check”, “The Start Card”, “Command Line” and “Permissions to Merge”
**Model tier:** standard

## Summary

Keep repository names, phase references and needs accurate before either start and through final-review feedback. Give the browser and terminal the same available answers and checks.

## Acceptance criteria covered

AC-LIST-01 (completes it; owned by phase 1), AC-LIST-03 (completes it; owned by phase 1), AC-CARD-01 (completes it; owned by phase 1), AC-CARD-02 (completes it; owned by phase 1), AC-HOLD-01 (completes it; owned by phase 1), AC-HOLD-03 (completes it; owned by phase 1), AC-PLAN-01 (completes it; owned by phase 1), AC-PLAN-02 (completes it; owned by phase 1), AC-SAME-01 (completes it; owned by phase 2), AC-CLI-01 (completes it; owned by phase 2), AC-CLI-02 (completes it; owned by phase 2)

## What the audit found missing

- **AC-LIST-01** Settings and terminal status omit explicitly naming split parents in `snapshot.ts::buildRepositoryRow` and `control/review-repositories.ts::reviewFacts`. `repository-check.ts::listRepositories` and `isNamed` can hide a resolved repository behind an unresolved folder with the same name, or assign the folder's phases to the resolved row in the reverse order. `listedRepositories` and `engine.ts::readReview/buildPhases` lose addressless rows or read phase associations from the plan being edited after a restart during feedback. If feedback starts before the first repository read is saved, the whole list can disappear on restart. Search `rg -n 'buildRepositoryRow|reviewFacts|isNamed\(row' src/engine/snapshot.ts src/control/review-repositories.ts`. Done when no site the search returns fails.
- **AC-LIST-03** `repository-check.ts::listRepositories` can drop an already set-up repository when the plan replaces its address with an unresolved folder of the same name. The interrupted setup lock is covered by Phase 3.
- **AC-CARD-01** `start-card.ts::repositoriesStand` calls a remembered checkout missing when Change opens a question with its checked folder still filled. The shared summary also undercounts when row names collide. Search `rg -n 'repositoriesStand|questionNeed|kind: "where"|rememberedFolder' src/engine`. The failing summary is shared by both starts. Done when no site the search returns fails.
- **AC-CARD-02** `engine.ts::otherNames/buildUsesSeveral/buildRepositories` can briefly show a list and card line for a single-repository PRD when a phase names another checkout of that same repository by folder. `repository-finding.ts::resolveNames` recognizes it as the PRD repository only after the checks return.
- **AC-HOLD-01** `repository-check.ts::readFound/readFolder` can skip independent worktree-folder needs while an existing branch has an unreadable origin or another branch or base problem. It misses a file occupying the fixed workspace root, including when all worktrees would be adopted elsewhere. An unreadable target folder can reject the whole `checkRepositories` batch instead of keeping the other actionable needs. A real branch held by another PRD can also tell the person to choose a different feature branch at final review, where that choice is already fixed. The name collision above can suppress a second repository's needs entirely.
- **AC-HOLD-03** `repository-cloning.ts::cloneOffers` can offer a cloned folder that `repository-search.ts::searchCheckouts` skips under a guarded home folder, so neither Check again path finds it. During an already-started review it can also hide the command if the PRD origin config is missing or unreadable, or clone from the wrong host if that origin now points outside GitHub.
- **AC-PLAN-01** The name collision in `repository-check.ts::listRepositories` can lose a retained base choice through `basesAfter` or drop an already set-up row when the plan changes. Resuming feedback also needs to retain the last reviewed rows and phase associations, including unresolved folders.
- **AC-PLAN-02** If Go on to the build is refused for missing refinement confirmation before its press check, `engine.ts` reopens review and checks repositories afterward. That fallback can find a repository need without the start card getting the feedback-applied repository-wait explanation that `feedbackWaits` supplies after an ordinary press.
- **AC-SAME-01** The finished-document `snapshot.ts::repositoryRows` can assign a missing folder and a resolved repository the same row key, so the card link selects the wrong row. A retry after partial new-branch setup can omit an unreachable origin because `worktree-setup.ts::checkFields` skips the completed entry. For a repository added by the selected branch's plan, `engine.ts::refreshStartPreview` can retain a previously saved blank base even after the preview reads a default, leaving the card showing Checking after the check has completed. The shared clone and summary gaps above apply to this start too.
- **AC-CLI-01** `control/review-repositories.ts::reviewFacts` shares the review row and phase omissions above. Its text and JSON also advertise a changeable base while the browser is asking for a checkout or has no branch choices, and can offer a settings command when an empty origin gives no branch the command can accept.
- **AC-CLI-02** In `engine.ts::controlView` a separate start failure can displace the repository needs from the `start-build` refusal before dispatch. The final-review `check-again` command skips the agent, model and billing refresh performed by the browser's `checkStartAgain`. `review-repositories.ts::choiceProblem` can also accept a cached base while the browser disables that picker during an unanswered checkout question, changing the saved base and ending permissions while the equivalent browser choice is unavailable.

## Phase dependencies

3 (setup ownership and branch locks), 4 (automatic merge confirmation at both starts)

## Carried forward from Phase 4

- After feedback sends the work back to an earlier stage, both merge questions name the repositories in `requirements.repositories` (`engine.ts::followNamedRepositories`, through `unreadRepositories`) until the plan is finished again. A change to what that list keeps, as AC-LIST-01 needs, changes those questions too.
- Known failures: two tests in `src/engine/stop-waiting.integration.test.ts`, "leaves a phase that is working alone…" and "leaves a phase it held back for Resume Kiln…", each fail about half the time, alone too. The test's own instruction is refused as busy when Kiln is still on another. They fail the same way on `8c75b47c`, which this branch was cut from (checked 2026-12-27).
