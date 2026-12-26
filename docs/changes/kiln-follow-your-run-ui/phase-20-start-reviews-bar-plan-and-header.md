# Phase 20: The start card, the reviews, the bar, the plan and the header agree with what Kiln does next

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "The Bar", "The Header Line", "The Start Card", "The Review Tab", "The Plan"
**Model tier:** standard

## Summary
The start card names every stop and everything that holds a start. The bar, the plan's rows, the header and the terminal's line count the right work, and name the right next step, also at a review that comes again, during setup and when a finished run is working again.

## Acceptance criteria covered
AC-START-04 (completes it; owned by phase 4), AC-START-06 (completes it; owned by phase 4), AC-START-07 (completes it; owned by phase 4), AC-REVIEW-02 (completes it; owned by phase 4), AC-JOURNEY-02 (completes it; owned by phase 1), AC-JOURNEY-03 (completes it; owned by phase 1), AC-JOURNEY-04 (completes it; owned by phase 1), AC-PLAN-01 (completes it; owned by phase 1), AC-PLAN-03 (completes it; owned by phase 1), AC-PLAN-04 (completes it; owned by phase 1), AC-PLAN-02 (completes it; owned by phase 2), AC-SETTINGS-02 (completes it; owned by phase 2), AC-PARALLEL-02 (completes it; owned by phase 3)

## What the audit found missing
Functions are in `src/engine/engine.ts` unless another file is named.

- **AC-START-04 and AC-JOURNEY-04, early merges that aren't allowed everywhere:** once early merges are allowed for any repository, every phase that will stop for one is left out, also those in a repository or branch the permission doesn't cover (`mergeBranches[].covered`). Found by searching for where early-merge stops are dropped: `phaseStops` in `src/engine/start-card.ts`, `runFacts` in `src/engine/run-facts.ts` and `stops` in `SettingsTab.svelte`. Done when no site the search returns drops the stop of a phase that isn't covered.
- **AC-START-04 and AC-SETTINGS-02:** after a Start that failed while setting up, the card, the time and token figures and the diagram still use the failed Start's plan (`clearStart` keeps `record.plan`; `shownPlan`, `phasesAtOnce`).
- **AC-START-06:** the card says "Every check passed" while Kiln still checks the base branch (`checkedDocuments` in `src/engine/start-card.ts` doesn't count the waiting `base` hold).
- **AC-START-07:**
  - Codex CLI or Antigravity CLI installed after Kiln was opened never clears the hold on **Check again** (`beginRefresh` uses the tools found at opening, in `src/kiln-command.ts`).
  - At both reviews, a feature branch that moved on or diverged on origin isn't on the card, and the press is refused (`pushLeavingReview`; `startHolds`).
- **AC-REVIEW-02:** feedback sent from the next work's card at a review has no choice of what comes next, as after **Recheck the documents** while the plan is read again, or under an exit hold (`nextCard` in `src/engine/work-cards.ts`).
- **AC-JOURNEY-02 and AC-JOURNEY-03, the bar:**
  - The review the person is at counts as done while its feedback or refresh waits for a session (`requirementsSection` in `src/engine/run-view.ts`, `workInProgress` in `src/engine/run-state.ts`).
  - An early review that comes again counts as done until then (`passedFinals` in `src/engine/run-facts.ts` covers only the final review). This also completes AC-PLAN-04: its row lacks **Waits for you**.
  - While a run is set up from work done by hand, the fill drops and comes back, from 75 to 50 to 75 percent (`countedAtStart` is empty once Start is pressed; `finishSetup` adds the counted audits only at its end).
  - When Kiln is closed just after the bar moved on, as with Ctrl+C or **Exit Kiln** once the next phase is named, the reopened bar is shorter: the furthest position is only in memory until the next save, and none is made while stopping (`noteJourney`, `save`, `runStop`).
  - Feedback at the final review while the home screen's exit holds the run reads as running (`workInProgress`).
  - A test audit that goes on without new phases or batches of fixes reads "Test audit, loop 2" in the bar (`auditsWords`, `expectedAuditKinds`, `plannedAuditRows`).
- **AC-JOURNEY-04, the header** (`src/engine/run-view.ts`):
  - A review comes before a chosen pause that it drops, and a running phase that will stop for an early merge comes before it too, but the pause is named (`chosenPause`). The order in the design's "The Header Line" changes with it.
  - The next stop leaves out the confirmation after the final review's feedback, and an item an audit reported that will hold the run before the pull request (`nextStop`; `holdRow`).
  - A phase added by an audit that waits is passed over, and the audit after it is named, and marked **Next** in the plan (`nextRow`). This also completes AC-PLAN-03.
  - A phase whose account Kiln is checking reads as waiting for the person, though Kiln goes on by itself (`neededFor`).
- **AC-JOURNEY-04, the terminal's line:**
  - `kiln run`'s reopening line (`formatDecisionLine` in `src/underway-output.ts`): paused between two requirements stages, it says "before the pull request"; with a stage next, it says neither **Interrupted** nor **Resume Kiln**; with a feature branch that isn't current, it says the phase plan doesn't read.
  - `kiln run`'s closing line says the run is complete while accepted new phases are prepared, and "before the pull request started" when the merge, the push of the plan or the check for new phases was under way (`describeStop`, `finishedStanding`).
  - `kiln status` says "Not started" while Kiln sets up a run from finished documents (`inspectionSnapshot` in `src/control/projection.ts`).
- **AC-PLAN-01, the requirements rows:**
  - The method plan's own review entry, made twice, is two rows and counts twice once the build has started (`requirementRows` in `src/engine/run-facts.ts`, `ranStageRows` in `src/engine/snapshot.ts`).
  - When a report puts the PRD back at an earlier stage than the one that ran, the stages between them read **Done before Kiln** though Kiln still runs them (`passedRequirementRows` in `src/requirements/rows.ts`, `adoptPlan`).
  - For finished documents, the method's stages aren't listed when Kiln read them on a fallback agent, or while the page was already open (`readFinishedRequirementsPlan` looks once, on the first choice only; the home screen's lookup tries the fallbacks).
- **AC-PLAN-01 and AC-PLAN-02, the audit rows:** the audits still planned disagree with the ones Kiln will run. With no delivery loop left and phases a test audit added, the next test audit has no row. After a limit is raised, the coming delivery audit has none, or one without its model (`auditStepAfterSettled` and `expectedAuditKinds` against `auditNext` in `src/audit/workflow.ts`; `auditsSection`).
- **AC-PLAN-03:**
  - Before the build, planned phases don't say that a pause, an exit or **Resume Kiln** holds them (`scheduleAhead` passes no hold).
  - A stopped preflight that holds the whole run isn't said on the phases it holds, and with a phase waiting for usage beside it a row reads **Next** (`standingHold`, `schedulePhases`; `markNext`).
- **AC-PLAN-03 and AC-PLAN-04, a finished run that is working again:** no phase says what it waits for or that it runs alone, a dependent phase can read **Next**, and the final pull request lacks **Waits for you** (`scheduleView` and `scheduleAhead` end at `completedAt`; `mergeSection`). This also completes AC-PARALLEL-02's heading in that state.

## Phase dependencies
1 (the bar, the header and the plan); 2 (the time and token figures); 4 (the start card and the Review tab); 12 (the start page, the bar and the plan's counts); 16 (the same card, rows and header); 18 (what holds work after a stopped preflight); 19 (a run that finishes a second time, and the heading over the cards)
