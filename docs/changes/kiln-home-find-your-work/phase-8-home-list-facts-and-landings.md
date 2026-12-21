# Phase 8: Show the right facts and landings on every Home line

**Closed:** 2026-12-16

**Added by delivery audit:** 2026-12-16, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md) — relevant section "The List Page"
**Phase plan:** [Execution order](kiln-home-find-your-work-phase-plan.md)
**Model tier:** standard

## Summary

Give every Home line the branch marks, kind and last change of the work it shows, keep those dates current while the page is open, and make Finished rows settle on the pull request, merge or commit that really delivered or cancelled the work, in folders of any size.

## Acceptance criteria covered

AC-SEARCH-01 (completes it; owned by phase 1), AC-RECENT-01 (completes it; owned by phase 1), AC-RECENT-02 (completes it; owned by phase 1), AC-FACTS-01 (completes it; owned by phase 1), AC-FINISHED-01 (completes it; owned by phase 1)

## What the audit found missing

- **AC-SEARCH-01** On `/home`, `shownLines` and `matchesSearch` in `view/src/lib/home-find.ts` compare the typed text with names as stored, without normalizing Unicode. A folder, branch or repository named "café" with its accent stored as a separate character isn't found by typing "café".
- **AC-RECENT-01** The order comes from each line's `lastChanged`, which is wrong, stale or missing in these cases:
  - `repositoryPrint` in `src/home/home.ts` hashes only the text of `git status`, so saving an already uncommitted source file again starts no rescan, and the open page keeps the old time. In other worktrees it reads only `source-material/`, so even a first uncommitted edit to `docs/initiatives/` there goes unnoticed.
  - In `scanRepository` in `src/home/scan.ts`, a planned PRD listed only on an unmerged branch is dated from the first copy found, the local one, even when `origin`'s branch of the same name has a newer list. `sourceChanged` weighs other copies only for `source-material/`.
  - The date cases under AC-FACTS-01 below.
- **AC-RECENT-02** The `recentRow` snippet in `view/src/screens/Home.svelte` draws the item's branch and change time. Where the next step comes from another branch (first case under AC-FACTS-01), the row names one branch and gives another's time.
- **AC-FACTS-01** Search `rg -n 'addSource\(|marks|lastChanged|lastChange\(|notMerged|kind:' src/home/scan.ts` for every place a line gets its kind, marks or date. These sites in `scanRepository`, reached from the Home list and `kiln home list`, fail:
  - **PRD lines whose next step comes from another branch.** `lineBranch` takes `evidenceBranch`, while `lastChanged`, on the line and in its Why panel, still dates the copy first chosen. `evidenceAt` also leaves out On origin only when the further copy is `origin`'s and a local branch has the same name.
  - **Source material Git ignores.** The folder is listed from disk, but `sourceChanged` takes times only from commits and `git status`, so the line has no Last changed.
  - **No known shared branch.** `sourceBranch` never marks Not committed on committed material that has since been edited. It also reads only the first branch holding the folder, so an intake record or brief on a later branch leaves the line saying Unfinished intake on the wrong branch.
  - **Material on `origin`'s shared branch, with uncommitted changes in the checkout.** The briefs and intake records, the folders Kiln can't start from, and the initiative lists read from `origin`'s copy carry only On origin only, never Not committed. The `received/` line checks both.
  - **A brief or intake record only on an `origin` branch, when the folder is on disk or a local branch of that name lacks the file.** The mark tests the folder (`elsewhereOnOrigin`, `onDisk`), not the file that makes the line a brief, so On origin only is missing. The `received/` line has the same test for material it finds elsewhere.
  - **A started run from source material with no PRD yet.** With no known shared branch and the run's branch gone, its date ignores the run's recorded base, so it has none. When its branch has changed only the source material, Not merged is missing, because `heldFor` reads only `docs/prds` and `docs/changes`.
  - **A run whose branch is `prd/` and a name other than its PRD folder's.** `holdingByDirectory` in `src/requirements/branches.ts` skips it, so the run's own line never says Not merged.
  - **An unfinished run whose branch and worktree are gone and whose PRD only `origin`'s copy of the shared branch holds.** `lineCopy` in `src/requirements/line-copy.ts` reads `origin`'s copy only when no run was started, so the line has no Last changed and no On origin only.

  Done when no site the search returns fails.
- **AC-FINISHED-01** A Finished row's date and link come from `landingSettled` in `src/home/scan.ts`:
  - `cached` in `src/requirements/commit-reads.ts` empties the whole cache once it passes 5,000 entries. A scan of a folder whose repositories hold about 1,700 branches or more needs more than that, so each rescan drops the landings just read. The rows stay on "Checking where it reached…" and Home rescans without end. Reproduced with 2,600 branches over four scans. The evidence and audit reads behind Checking next step… use the same cache, so those lines return to checking the same way and the progress line doesn't leave (AC-READING-02, completed in phase 9).
  - `cancelledAt` credits a cancellation to a later merge of an older branch that changed another file in the PRD's folder: the walk meets the older branch's uncancelled plan first and stops at that merge. Reproduced: a cancellation made by pull request 41 was linked to pull request 45.
  - `closuresAt` and `cancelledAt` don't follow renames, so moving a finished PRD's folder or a closed phase document replaces its date and link with the move's. Reproduced: a build merged by pull request 12 was linked to pull request 50, which moved its folder.

## Phase dependencies

1 (the Home list and Finished rows), 3 (source facts and search) and 6 (source dates and kinds, and cancellation wording).
