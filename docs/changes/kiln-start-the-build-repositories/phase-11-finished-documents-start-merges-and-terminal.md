# Phase 11: Say the same before a start from finished documents, in the merge settings and in the terminal

**Closed:** 2026-12-27
**Added by delivery audit:** 2026-12-27, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — “The Start Card”, “A Branch Name Already in Use”, “Permissions to Merge”, “Command Line” and “Integration Points”
**Model tier:** standard

## Summary

Keep each repository, its base branch and its needs in view before a start from finished documents when a folder goes, the plan has a problem or the PRD is reset. Name every base branch a merge permission covers. Make a refused `kiln start-build`, the command help and the guide say everything the page does.

## Acceptance criteria covered

AC-MERGE-01 (completes it; owned by phase 2), AC-SAME-01 (completes it; owned by phase 2), AC-CLI-01 (completes it; owned by phase 2), AC-CLI-02 (completes it; owned by phase 2), AC-GUIDE-01 (completes it; owned by phase 2)

## What the audit found missing

- **AC-MERGE-01** Before a start from finished documents, a repository that shares its short name with another is renamed when the other one's folder goes, or when the plan gains a second one. Its choice in `settings.bases` is then not found, so the default base branch is filled in and named in the merge question. When the old choice comes back, **Merge automatically** stays on for a base the person wasn't asked about. `engine.ts::resolveNamesNow`, the `resolve` inside `refreshStartPreview`, and `kiln-command.ts::startContext` (which feeds `start-checks.ts` and `fillNamedBases`) all resolve names without passing what is already listed, as the final review does.
- **AC-MERGE-01** In that state `engine.ts::mergeBranches` gives the missing repository its bare name, so both are called the same in the questions and the lines under the settings.
- **AC-MERGE-01, AC-SAME-01** While the phase plan has a structural problem, `start-checks.ts` returns no named repositories and `engine.ts::rerunStartChecks` empties the list.
  - The merge questions then name only the PRD's repository though others have a chosen base branch, and a Yes covers those too once the plan is fixed.
  - The card's **Repositories** line, the list, every need, its link and its clone command disappear, and the Branch section turns into the form for one repository. The final review keeps what was listed. An existing branch does the same when neither plan can be read (`start-from.ts`).
- **AC-SAME-01** A row with a fixed base branch doesn't say when it was set. `snapshot.ts::repositoryRows` never gives `baseSet` before a start; the PRD's “Design to Build” shows it at both starts.
- **AC-SAME-01** On a new branch, after a **Start** that stopped partway, an origin that can't be read makes Kiln say of its own branch “That branch already exists in B. Choose a name…”, beside the true need about origin. `worktree-setup.ts::isOwnBranchAt` takes an unread origin as proof that the branch isn't Kiln's, and `checkBranchName` and `checkFields` then say the name is in use.
- **AC-SAME-01** When a repository an earlier **Start** set up has lost its main checkout, the row says origin couldn't be reached, which is false. `engine.ts::readFields` calls `originBranches` in the folder that has gone. Phase 10 fixes the same fault at the final review.
- **AC-SAME-01, AC-MERGE-01** Right after **Reset Kiln for this PRD**, on the page still open, a repository named by a folder that isn't there has no row and isn't counted, its need has no link, and the merge questions leave it out, until a reload or **Check again**. `kiln-command.ts::resetEngine` and `makeEngine` don't pass on `unusableRepositories` from the start checks.
- **AC-CLI-01** For a branch name already in use, `kiln status` gives the rename command without what the row says beside it: that it renames the branch on GitHub too, and that this closes any pull request open from it. It also leaves out where the branch is and how many commits it holds. `src/control/review-repositories.ts::reviewFacts` and `reviewText` don't use `need.taken` for these.
- **AC-CLI-02** When the check that `kiln start-build` makes itself finds a need, the refusal leaves out documents that changed since their review, and anything else holding the build, though the start card lists them. `engine.ts::startBuildNow` returns only `finalStartProblems` and the needs, without `finalPagesStale` or the route's holds. `available["start-build"]` doesn't look at the changed documents either.
- **AC-CLI-02** While a check the person waits for is running, `kiln start-build` is refused only with “Kiln is still checking the repositories.”, though the card still lists earlier needs, failed checks, changed documents and what holds the route. `engine.ts::controlsNow` returns that sentence alone; the design's Command Line table asks for every sentence the card lists.
- **AC-CLI-02** The command help in `prompts/kiln-command-contracts.json` is out of date.
  - `locate-repository`: its limits, the meaning of `control_unavailable` and the address and path argument say it is accepted only at a stop, though it works at the final review and during its feedback.
  - `settings`: its errors leave out `check_unavailable` and `setting_fixed`, and nothing describes `operation.ended_by`.
- **AC-GUIDE-01** `docs/kiln-command-line-and-bot-control.md` says `start-build` “waits for a clear review”. It doesn't wait: it is refused, with every reason the start card lists.

## Phase dependencies

7 (the start card's rows before a start), 8 (needs and questions at both starts), 9 (merge settings and terminal answers), 10 (the shared checks and rows it corrects)

## Carried forward from Phase 10

- **A worktree or checkout that has gone.** `repository-check.ts::readSetUp` now asks origin from the main checkout when the worktree can't be read, and says nothing of origin when that is gone too. `engine.ts::readFields` needs the same answer.
- **Whose branch it is.** `finishSetup` and additions before the build pass a mark to `addEntryWorktree` and `undoEntry`, so a branch at the right commit is Kiln's only with git's own first reflog line or the entry's record. `isOwnBranchAt` still goes by the commit.
- **The order of page requests.** Before Start the page sends **Check again**, an answer and **Change** one at a time (`view/src/lib/api.ts`), because `rerunStartChecks` ends by writing what it read when it began. Once the run has started they overlap.
- **Known failures, verified 2026-12-27:** the two "a held instruction" tests named in Phase 9's document.
