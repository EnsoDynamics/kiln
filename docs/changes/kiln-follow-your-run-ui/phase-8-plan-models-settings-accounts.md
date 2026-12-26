# Phase 8: The plan, the choices and the accounts match what the run will do

**Closed:** 2026-12-23
**Added by delivery audit:** 2026-12-23, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "The Bar", "The Start Card", "Rows and When They Can Change", "Letting Kiln Merge", "Phases at Once", "What Is Saved and Who Follows It", "The Tab and Its Editor", "Rows That Are Over", "The Plan", "Accounts"
**Model tier:** standard

## Summary
The bar and the plan keep every row in its place with the right state, the start card says what this PRD's start really does and everything that holds it, and the Models tab, the Settings tab and the Accounts card follow the work Kiln will really start next.

## Acceptance criteria covered
AC-JOURNEY-02 (completes it; owned by phase 1), AC-PLAN-01 (completes it; owned by phase 1), AC-PLAN-04 (completes it; owned by phase 1), AC-PLAN-02 (completes it; owned by phase 2), AC-MODELS-01 (completes it; owned by phase 2), AC-MODELS-04 (completes it; owned by phase 2), AC-SETTINGS-01 (completes it; owned by phase 2), AC-SETTINGS-04 (completes it; owned by phase 2), AC-DEFAULTS-02 (completes it; owned by phase 2), AC-PARALLEL-01 (completes it; owned by phase 2), AC-ACCOUNTS-01 (completes it; owned by phase 3), AC-ACCOUNTS-02 (completes it; owned by phase 3), AC-START-04 (completes it; owned by phase 4), AC-START-07 (completes it; owned by phase 4), AC-SAME-01 (completes it; owned by phase 4)

## What the audit found missing

- **AC-JOURNEY-02:** `partsOf` and `standingOf` in `src/engine/run-view.ts` say **Done before Kiln** for any part that took no session's time, such as Merge when Kiln finds the branch already merged during its own run. `mergesByItself` in `src/engine/run-state.ts` stays true once a merge that Kiln started by itself has stopped, so the bar says "Merges by itself" while the run needs the person; its other callers read the same answer (`workInProgress`, `src/engine/merge-card.ts`, `src/engine/run-words.ts`, `src/engine/terminal-view.ts`, and `mergeSection` and `nextStop` in `src/engine/run-view.ts`). The stage count drops the stages done by hand in the first case under AC-PLAN-01.
- **AC-PLAN-01:**
  - The rows of stages done by hand are lost when Kiln's first session is a feedback session (`requirementsBefore` is saved in `src/engine/engine.ts` only for a `stage` session), or when the plan is read before any stage session ran (`adoptPlan`, same file).
  - A stage passed over in Kiln's own run is marked **Done before Kiln**, because `begunByHand` in `src/engine/engine.ts` asks how the run began, not who did the stage.
  - Requirements opens again while feedback is worked in at the final review, or that review is refreshed: `planSections` in `src/engine/run-view.ts` tests only `feature.state`.
  - The Next stage row says the rows before it drop away, and they stay (`PlanRow.svelte`).
- **AC-PLAN-04:**
  - A skipped delivery audit moves below the test audit once that starts (`auditsSection` in `src/engine/run-view.ts`).
  - What was waived on the final pull request goes from the Merge row once a merge starts (`mergeSection`, same file, and `mergeRow` in `src/engine/snapshot.ts`).
  - Rows from an earlier run don't say what was waived (`recordedRequirementRows` in `src/engine/run-facts.ts`; `phaseViews` in `src/engine/snapshot.ts`).
  - The early review says **Waits for you** when the technical design is already written, though `reviewDue` in `src/requirements/stages.ts` won't stop there (`requirementsSection` in `src/engine/run-view.ts`).
- **AC-PLAN-02:** with 2 or 3 at once, `headsUp` in `src/engine/engine.ts` puts the fallback on the first unstarted phase in plan order, not the one the schedule starts next, and gives up when that one has none (`parallel-thresholds.integration.test.ts` records the difference). At the final review `unfinishedActivityKeys` lists only stages, so no preflight or phase row shows its fallback; before a start from finished documents only the Preflight row can. Pressing the first choice the Models tab already shows doesn't give up the choice made on the plan, because `Segments.svelte` ignores a press on the shown value.
- **AC-MODELS-01:** `namedProviders` in `src/models/model-differences.ts` counts the choices now in force on a row that is over, so a percentage shows for a provider the table doesn't name.
- **AC-MODELS-04:**
  - On the Folder missing page the Preflight row is locked though Start would run another: `preflightAhead` in `src/engine/engine.ts` is false whenever the folder is missing. Starting from the base branch, the row can always be changed. From the existing feature branch, it can when that start ends a pause, or when no preflight has reported ready or been marked done and the run isn't held at Needs you. `preflightAhead` is also false when a phase needs the person beside others that **Resume Kiln** would go on with.
  - When the installed method has no build preflight, the row stays open for the whole build (`over` in `src/engine/models-tab.ts`).
  - **Refining the design** reads **Done** when the design was refined by hand before the run and Kiln ran only later stages (`overReasons`, same file).
- **AC-SETTINGS-01 and AC-SAME-01:** after a Start that failed partway, `BranchSettings.svelte` drops the **Work on** choice and shows the branch fields as plain text without a reason, and the Branch row in `src/engine/setting-rows.ts` ignores that the workspace is fixed.
- **AC-SETTINGS-04:** while new phases are offered, the question about **Merge automatically** leaves out a repository only those phases use (`mergeBranches` in `src/engine/engine.ts`; the offer has it in `repositories`).
- **AC-DEFAULTS-02:** while the pull request session is being launched, **Go back to my defaults** on the Models tab changes rows that are fixed (`useDefaultsLocked` in `src/models/model-defaults-edit.ts`).
- **AC-PARALLEL-01:** `buildAhead` in `CardsHeading.svelte` leaves the button out at a stop for a step before the PRD.
- **AC-ACCOUNTS-01:** which accounts count as named (`accountsView` and `buildAccounts` in `src/engine/accounts.ts`) follows neither **One for everything**, a model chosen on a plan row, nor a model saved for a skill. After a restart with one interrupted phase and earlier work that hasn't started, the interrupted phase's account isn't shown as in use.
- **AC-ACCOUNTS-02:** `accountsContext` in `src/engine/engine.ts` and `closenessOf` in `src/engine/accounts.ts`:
  - At the final review the build's first work isn't the next work, so no account says it is close.
  - The merge Kiln will start by itself is never the next work.
  - With one phase in progress, an earlier phase the schedule starts next is skipped.
  - For work whose choice was already settled, only the agent it goes to is known, so the line can wrongly say no other choice can take it.
  - The line isn't drawn for an account none of the Models tab's rows name.
  - With fallbacks always used, it never names the agent new work then goes to.
- **AC-START-04:** `startsFrom` in both `src/engine/start-card.ts` and `src/engine/run-view.ts` asks how the run began, so after **Reset Kiln** on a run from source material whose PRD is written, the card says **Start the requirements** and not where the PRD stands. `waitsLine` promises both stakeholder reviews when the technical design is already written. `modelsLine` says "Your defaults" when the PRD's own models can't be read, and "This PRD's own" when the defaults can't.
- **AC-START-07:** at the final review a failed check names only the missing file (`readFinalStartChecks` in `src/engine/engine.ts`). `src/engine/start-card.ts` says "Fix what failed, then reload." when nothing on the card says what failed. Only the first agent that isn't ready is said, and separate charges aren't said while another model problem stands (`modelsProblem` and `buildRouteHold` in `src/engine/engine.ts`; `startHolds` in `src/engine/start-card.ts`).

## Phase dependencies
1 (the bar and the plan); 2 (the Models and Settings tabs, and phases at once); 3 (the Accounts card and the button over the cards); 4 (the start card); 6 (the merge's card, which reads whether Kiln merges by itself)
