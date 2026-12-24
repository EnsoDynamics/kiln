# Phase 12: The start page, the reviews, the bar and the plan hold in every state

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-23, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "The Bar", "Which Page", "Tabs, Addresses and Going Back", "The Start Card", "The Review Tab", "The Plan"
**Model tier:** standard

## Summary
The start page stays whole after a reset and while Kiln sets a run up, and says everything that holds a start. A review keeps the choice of what comes after it, and the bar and the plan show the right work as done, next or skipped, also in a run that goes on after an earlier one.

## Acceptance criteria covered
AC-JOURNEY-02 (completes it; owned by phase 1), AC-JOURNEY-03 (completes it; owned by phase 1), AC-START-01 (completes it; owned by phase 1), AC-PLAN-01 (completes it; owned by phase 1), AC-PLAN-03 (completes it; owned by phase 1), AC-PLAN-04 (completes it; owned by phase 1), AC-NOW-03 (completes it; owned by phase 3), AC-START-04 (completes it; owned by phase 4), AC-START-06 (completes it; owned by phase 4), AC-START-07 (completes it; owned by phase 4), AC-REVIEW-02 (completes it; owned by phase 4), AC-SAME-01 (completes it; owned by phase 4)

## What the audit found missing

- **AC-START-01 and AC-SAME-01, a blank start page:** after **Reset Kiln** on a PRD with finished documents, pressing **Start the build** empties the page until the worktrees are ready: no header, bar, tabs, start card or accounts. The reset clears the server's `documents`, and `resetDocuments` in `src/engine/engine.ts` returns nothing once `startedAt` is set, so `withRunView` drops `snapshot.start` while `pageOf` still says the start page. The documents have to last until the setup completes.
- **AC-SAME-01, the same window from source material or begun requirements:** `requirementsView` in `src/engine/snapshot.ts` gives `start` and `starting` only while `startedAt` is unset, so during setup **Work on** loses its two choices in `BranchSettings.svelte` and the header reads "Not started".
- **AC-START-04:**
  - After a reset whose first read of the documents fails, a PRD begun by hand gets the card for finished documents and **Start the build**. `resetEngine` in `src/kiln-command.ts` makes the record's `requirements` only when that read succeeds, and `rerunStartChecks` never does, so **Check again** can't put it right.
  - `standsAt` and `designFound` are set only by `adoptStartedByHand`, so choosing another branch in Settings leaves the card saying where the first one stands.
- **AC-START-06:**
  - With an existing branch chosen, the repository problems of the checkout's own plan still hold the start (`startBlockedBy` and `startCheckFailures` in `src/engine/engine.ts`), beside "Every check passed."
  - After a reset with the documents only on a branch that hasn't merged and **A new branch** chosen, the card counts 0 criteria: `startCheckDocuments` in `src/engine/snapshot.ts` and `resetDocuments` don't read `report.branchDocuments`.
- **AC-START-07:**
  - Where the first choice's agent needs separate charges allowed and the wording for a skipped fallback comes first, the charges aren't said (`spendingHoldsOf`).
  - At the final review, a worktree on another branch than the feature branch isn't a hold. `readFinalStartChecks` never reads the branch, and `requirementsCommitted` refuses only once the button is pressed.
  - With an existing branch, only the first problem is said (`existingBranchPreview` in `src/engine/start-from.ts` collects them all; `existingBranchFields` in `src/engine/engine.ts` keeps one, and skips a repository with no base on origin without a word).
  - On a page `kiln run` opened, **Check again** can't clear "different PRD documents from this checkout" once the checkout has been brought up to date: `prdTree` is read once, and `rerunStartChecks` returns early without `options.startChecks`, which only a reset passes. The documents the card counts stay as first read too.
- **AC-REVIEW-02:**
  - Feedback sent while a review is being refreshed, from its card or by `kiln feedback`, has no choice of what comes next, no line saying it, and a start button that can't be changed to **Start when my feedback is in**. `addFeedback` in `src/engine/engine.ts` records `feedbackSentAt` and `afterFinalFeedback` only while `reviewStop` is set; `atReview`, `setAfterFinalFeedback` and `startWaits` (`src/engine/start-card.ts`) follow from that. **Resume** with a reply on a stopped refresh takes the same route.
  - When the run is paused between the final review's feedback and the build, `readyReview` drops `feedbackSentAt`, so the page says the review is rechecked and has no feedback field.
- **AC-JOURNEY-02** (`src/engine/run-view.ts`, `src/engine/run-facts.ts`):
  - When every phase was built by hand, a preflight that ran makes Phases say "Done" with the preflight's minutes and not **Done before Kiln** (`doneWords`, `partOfActivity`, `sectionMs`).
  - A run from source material whose plan arrives during its first session says "9 stages" where it says "0 of 9 done" (`begun` in `partsOf`).
  - Merge's time drops while a push of new phases' plan is open, because `sectionMs` stops at `completedAt`.
- **AC-JOURNEY-03:**
  - A Start that fails leaves the bar's furthest point and drawing in the record (`clearStart` in `src/engine/engine.ts` keeps `record.journey`), so the next page starts further along than the run is.
  - When a review is to be made again next, as in a pause between a feedback session and the refresh, the marker and the next card name phase 1 or the technical design stage: `requirementsView` in `src/engine/snapshot.ts`, `requirementsSection` and `nextRow` in `src/engine/run-view.ts`, and `pausedStages` in `view/src/lib/progress.ts`. This also completes the next card of AC-PAUSE-03. Cover a method plan whose review is an entry of its own.
- **AC-PLAN-01:**
  - The Preflight row is missing at a final review with every phase closed or no phase plan yet (`requirementsPreflight` in `src/engine/snapshot.ts`).
  - The method's plan lists the technical design overview twice, before and after design refinement. When a PRD was begun by hand, Kiln's first report matches the first one: a finished stage is shown again as planned, a stage done by hand reads as Kiln's, or Kiln's own reads **Done before Kiln**. `advanceCursor` in `src/requirements/rows.ts` looks for the next stage from the old cursor and not after what ran; `passedRequirementRows` in the same file, and the stage's key after the first report and `adoptPlan` in `src/engine/engine.ts`, match the same way.
  - The one Preflight row takes the last preflight as displayed, and `activityViews` in `src/engine/snapshot.ts` moves each one above the work it ran ahead of. After two that gave no report the row can show an older preflight than the one running (`preflightRow` in `src/engine/run-view.ts`).
- **AC-PLAN-03, AC-PLAN-04 and AC-PLAN-01, work that is over but reads as still to do** (`phaseViews` in `src/engine/snapshot.ts`; `phaseRowView` and `nextRow` in `src/engine/run-view.ts`):
  - A phase skipped with a waived plan problem (`skippedByWaiver`) reads **Planned** or **Next**, and Phases never reaches **Done**.
  - In a run that goes on after an earlier one, a phase marked done there without its document being closed, or skipped there, reads as not started, with no waived line and with **Change**. `withCarriedFinished` in `src/engine/engine.ts` closes only receipts without a waiver, though `carriedClosed`, which the schedule uses, has them.
- **AC-PLAN-04:**
  - A requirements stage marked done without a report Kiln could use loses its row and its waived line (`shownStage` in `src/engine/run-facts.ts`, `ranStageRows` in `src/engine/snapshot.ts`, `recordedRequirementRows`).
  - A review marked done with a check waived doesn't say so while the run waits at that review (`PlanRow.svelte` shows it only on a row that is done).
- **AC-NOW-03:** going from the Folder missing page to the run page doesn't open at the top (`dropsTab` and the page effect in `view/src/App.svelte`).

## Phase dependencies
1 (the bar and the plan); 4 (the start page and the reviews); 7 (what a phase waits for); 8 (the plan and the start card)
