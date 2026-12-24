# Phase 16: The start page, the reviews, the bar, the plan and the header agree with what Kiln will do

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "The Bar", "The Header Line", "The Start Card", "The Review Tab", "The Plan"
**Model tier:** standard

## Summary
The start card says everything that holds a start back and everywhere the run will stop. Feedback always goes with a choice of what comes next. The bar, the plan's rows and the header count the right work and name the right next stop.

## Acceptance criteria covered
AC-START-04 (completes it; owned by phase 4), AC-START-07 (completes it; owned by phase 4), AC-REVIEW-02 (completes it; owned by phase 4), AC-JOURNEY-02 (completes it; owned by phase 1), AC-JOURNEY-03 (completes it; owned by phase 1), AC-JOURNEY-04 (completes it; owned by phase 1), AC-PLAN-01 (completes it; owned by phase 1), AC-PLAN-04 (completes it; owned by phase 1), AC-KEEP-01 (completes it; owned by phase 6)

## What the audit found missing

- **AC-START-04** (`src/engine/start-card.ts`):
  - The line that Kiln may merge during the build goes away while Kiln sets the run up, because `mergeBranches` in `src/engine/engine.ts` then lists only repositories already set up. The help on the Settings tab falls back to "the base branch" for the same reason.
  - The line saying where Kiln waits leaves out the phases at which the run will stop for an early merge that isn't allowed, so the card can say it merges without waiting while the Settings tab names the stop (`waitsLine`; `earlyMergeStops` in `view/src/lib/documents-found.ts`). The same at the final review.
  - Requirements begun by hand, with commits that aren't pushed: the card, and the **Early stakeholder review** row, say where origin's older copy stands, though the start goes from the local one (`refreshStartPreview` in `src/engine/engine.ts`).
- **AC-START-07:**
  - Early merges agreed for a repository the plan no longer names aren't on the card, and Start is then refused (`dropStaleEarlyMerges` runs only on a change of branch, base or folder, not when the checks or the page are read again).
  - At the final review, an agent that isn't ready or charges to accept aren't shown while the phase plan is missing or unreadable (`buildRouteHolds` and `buildRouteRecheck` in `src/engine/engine.ts`).
  - The note to reload is still there beside **Check again**. Found by searching the text a person reads in `src` for `reload`: `FIX_WHAT_FAILED` and the refusal over an unreadable commit in `src/engine/engine.ts`, `halfMadeMessage`'s caller in `src/engine/start-from.ts`, and the unreadable source material in `src/engine/worktree-setup.ts`. "Reload this page to see the run", for a run started elsewhere, stays. Done when no site the search returns tells a person to reload where the start card has **Check again**.
- **AC-REVIEW-02:**
  - Feedback that sent the PRD back to an earlier stage, while the run is paused or held for exit, still promises the build and leaves the start button (`driveRequirements` returns before it drops the choice; `atReview`).
  - Feedback sent from the session's card while the early review is refreshed has no choice of what comes next, and always goes on (`MessageField.svelte`, `ReviewTab.svelte`).
  - The session page of a review that waits for the person has a feedback field with no choice (`messageOf` in `src/engine/work-cards.ts`, `SessionBody.svelte`).
- **AC-JOURNEY-02, the count of stages** (`src/engine/run-state.ts`, `src/engine/run-facts.ts`, `src/engine/snapshot.ts`):
  - A stage settled by hand, by **Resume** or **Check again**, whose report says it wasn't finished is listed twice, as done and as next: "1 of 7 done" becomes "2 of 8 done". With no usable report it is in no row, and the count is one short.
  - A stage marked done without a report that ran before any plan was read isn't counted (`countedStages`).
- **AC-JOURNEY-02, the rest:** the time of a phase that an audit added and that was then split counts under Phases, not Audits (`addedBy` and `sectionMs`).
- **AC-JOURNEY-02 and AC-PLAN-04:**
  - With a critical item open and no audit left, the bar says "Merges by itself" and the row lacks **Waits for you**, though Kiln will hold the merge. `mergesByItself` in `src/engine/run-state.ts` doesn't read what `mergesItself` in `src/engine/engine.ts` knows.
  - After final-review feedback sent the PRD back to a stage, the final review still reads **Done** and counts, though Kiln stops there again.
- **AC-PLAN-04:** a final review that is made again with the build to follow says **Waits for you**, and so does an early review that is only refreshed (`requirementsSection` in `src/engine/run-view.ts`).
- **AC-PLAN-01:**
  - The method plan's own review entry has no row, or reads **Done before Kiln**, while the run is held before that review is made (`advanceCursor` and `passedRequirementRows` in `src/requirements/rows.ts`).
  - A phase closed by hand during the run reads **Done before Kiln** on its row, on the section and in the bar (`src/engine/run-view.ts`), which also completes AC-JOURNEY-02.
  - When the plan is read while a stage runs that the plan lists twice, as the design overview is, the stage done by hand loses its row, the running one shows beside a planned copy, and the count drops by one (`adoptPlan` and `judgeRequirements` in `src/engine/engine.ts`, `withRowsBefore` in `src/engine/run-facts.ts`).
- **AC-JOURNEY-03:** pressing the marker while the next work waits to start finds no card, because its target is `next` and the card's is `work-next` (`markerOf` in `src/engine/run-view.ts`). On the start page it goes to the start card instead.
- **AC-JOURNEY-04:**
  - "Your pause, after …" names a phase Kiln is still preparing, which won't start before the pause (`chosenPause` in `src/engine/run-view.ts`).
  - While final-review feedback is worked in with the build to follow, the next stop leaves out the phase that stops for an early merge (`earlyMergeStops` in `src/engine/run-facts.ts` reads only the build's plan).
  - After the merge, a branch that received work without a final pull request isn't named (`mergedInto`; `evaluateRepositories` in `src/engine/development-delivery.ts` records nothing for a repository delivered wholly by early merges).
  - In the terminal, a finished run says it is complete while its pull request waits or was closed, and with several phases in progress it names one (`describeStop` in `src/engine/engine.ts`). `kiln-run-underway.integration.test.ts` and `kiln-run-start.integration.test.ts` hold today's words.
- **AC-KEEP-01:** a refusal says "Choose A new feature branch", but the control is **A new branch** (`src/engine/start-from.ts`). `start-from-branch.integration.test.ts` and `repository-label-messages.integration.test.ts` hold today's words.

## Phase dependencies
1 (the bar, the header and the plan); 4 (the start card and the Review tab); 6 (the kept words); 8 (the plan's rows); 9 (the kept words); 12 (the start page, the bar and the plan's counts); 15 (the pause's words for a phase still being prepared, and which run counts as delivered)
