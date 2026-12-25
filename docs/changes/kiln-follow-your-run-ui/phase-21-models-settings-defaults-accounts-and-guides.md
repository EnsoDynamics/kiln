# Phase 21: Models, settings, defaults and accounts keep to what can still change, and the guides match

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "Settings", "The Person's Defaults", "Models", "Accounts"
**Model tier:** standard

## Summary
Every row says what is true now and can be changed exactly when it still matters. Going back to the defaults leaves finished work alone, Model defaults says nothing about one PRD, and the Accounts card shows the account the next work will use.

## Acceptance criteria covered
AC-SETTINGS-01 (completes it; owned by phase 2), AC-SETTINGS-04 (completes it; owned by phase 2), AC-DEFAULTS-01 (completes it; owned by phase 2), AC-DEFAULTS-02 (completes it; owned by phase 2), AC-DEFAULTS-03 (completes it; owned by phase 2), AC-MODELS-02 (completes it; owned by phase 2), AC-MODELS-03 (completes it; owned by phase 2), AC-MODELS-04 (completes it; owned by phase 2), AC-MODELS-06 (completes it; owned by phase 2), AC-PLAN-02 (completes it; owned by phase 2), AC-ACCOUNTS-01 (completes it; owned by phase 3), AC-ACCOUNTS-02 (completes it; owned by phase 3), AC-KEEP-01 (completes it; owned by phase 6), AC-GUIDE-01 (completes it; owned by phase 6)

## What the audit found missing
Functions are in `src/engine/engine.ts` unless another file is named.

- **AC-SETTINGS-01:**
  - With new phases offered, the lines of **Final pull request** and the extra steps describe the finished run's audits, and while the last allowed loop runs they say no audit is left (`auditsCanRun` in `view/src/lib/optional-steps.ts`; three uses in `SettingsTab.svelte`).
  - The **Final pull request** row still says Kiln waits for the person to press Merge once the merge has started or is done (`SettingsTab.svelte`). While the home screen's exit holds the merge, it says the merge is starting (`pull` in `src/engine/setting-rows.ts`).
  - Once **Branch** can't be changed, nothing says what it does (`BranchSettings.svelte`). With new phases offered, its reason names **Start from** also when the offer has no such control (`settingRows`; `CompletedPlanCheck.svelte`).
- **AC-SETTINGS-04, repositories the question leaves out:**
  - One with no base branch, when new phases are offered (`evaluateContinuationReadiness` in `src/engine/continuation-readiness.ts`).
  - Those not set up yet, once the plan stops reading (`readNamedNotSetUp` empties the list and never fills it again), and one whose base branch couldn't be read once (`followNamedRepositories`).
  - One of two with the same short name (`mergeBranches` compares labels; `labelSet` has no plan before the build).
- **AC-DEFAULTS-01:** once new phases are accepted, the tabs say "These are your defaults. A change saves right away" or "Saved for this PRD only", though none are offered any more (`settingsStanding` in `src/engine/setting-rows.ts`, `ModelsTab.view` in `src/engine/models-tab.ts`). `setting-rows.test.ts` holds today's answer.
- **AC-DEFAULTS-02, rows that can no longer change:**
  - Before Start, **Go back to my defaults** changes the models of requirements work done by hand. The same while new phases are offered on a PRD saved by an earlier Kiln (`keepRowsOver` in `models-tab.ts`, `useDefaultsLocked` in `src/models/model-defaults-edit.ts`).
  - `kiln model-defaults use-defaults --prd` while the pull request's session is being launched changes the rows that launch holds (`src/control/model-defaults-command.ts` never reaches `holdLaunchingRows`).
- **AC-DEFAULTS-03:**
  - A change to a setting no default holds, or an offer of new phases going away, doesn't check whether the PRD follows the defaults again (`note` in `src/engine/settings-tab.ts`, `applySettings`; `keepRowsOver`).
  - A PRD's first own change can keep defaults that were replaced a moment before (`applySettings` doesn't read them again first, as Start does).
  - `kiln settings <PRD>` for a PRD that hasn't started and follows the defaults prints the record, not the saved defaults (`src/control/client.ts`).
- **AC-MODELS-02 and AC-MODELS-03:**
  - Model defaults never shows the models of Claude Code, Codex or Antigravity CLI when their lists are read after the page opened, so a choice can't be picked or started there (`ModelDefaults.svelte`).
  - A new fallback removed before its first save has answered comes back (`remove` in `ModelsTable.svelte`).
- **AC-MODELS-04:**
  - **Preflight** is **Done** and locked while going on will run another, once the pull request's session has run (`rowsOver` in `src/models/rows-over.ts`, `ModelsTab.over`).
  - A merge refused before its agent ran says its choice can't be changed once the run is complete, though it can (`choiceOrigin` in `src/engine/activity-models.ts`).
  - On the Folder missing page, a first choice for Preflight, Audits or Final pull request is refused when the plan has a choice of its own (`rowReturnRefusal`). This also completes AC-PLAN-02 and AC-DEFAULTS-01.
  - In the terminal, Final pull request reads "Running now" after the merge (`recordedFixedRows` in `models-tab.ts`).
- **AC-MODELS-06:**
  - Model defaults shows facts of the PRD it was opened from: Preflight's help, and the line under **One for everything** (`ModelsTable.svelte`).
  - A stop sends the person to Model defaults after the PRD got models of its own (`launchSource` in `activity-models.ts`, drawn in `StopNotes.svelte` and `SessionBody.svelte`).
- **AC-PLAN-02 and AC-ACCOUNTS-01, the next work of requirements begun by hand:** a stage or review already done still counts as next, so the row that runs next shows no fallback and the card shows the wrong account in use (`unfinishedActivityKeys` calls `plannedRowsOf` without `designWritten` and `requirementsBefore`, as `requirementsView` in `src/engine/snapshot.ts` has them).
- **AC-PLAN-02:**
  - The row that pushes new phases' plan has no **Change** when the push stopped before its agent ran (`checkModelChange`; `rowModelTarget` in `view/src/lib/models.ts`).
  - When a finished run is working again, planned audits have no row with **Change**, rows show no fallback, and a change that is offered is refused. Found by searching `engine.ts` and `snapshot.ts` for `completedAt` where they decide what can change or comes next; this also completes AC-ACCOUNTS-02. Done when no site the search returns treats a run that is working again as finished. Phase 20 already gave such a run its planned audits and batches of fixes as rows (`plannedRows` and `batchRows` in `snapshot.ts`, through `workingAgain`); what those rows offer and refuse is still to do.
- **AC-ACCOUNTS-01** (`accountsContext`):
  - Feedback that waits isn't the next work (`unfinishedActivityKeys`; also AC-ACCOUNTS-02).
  - For work stopped before any session began, the card shows the first choice's account, not the one its launch used.
  - A stop recorded on the last audit or pull request while the next audit was being chosen shows that work's account (`nextActivity`).
- **AC-ACCOUNTS-02:**
  - A merge that a critical finding will hold still counts as work Kiln starts by itself (`mergesNext`).
  - A push of new phases' plan that is stopped or held before its agent ran doesn't count as the next work, nor do the phases Kiln starts once it is pushed (`launchOrder`, `rowsAhead`).
  - The next audit's account is worked out without the kind of audit (`accountsContext` calls `routeCandidate` without it).
- **AC-KEEP-01:** a sentence says "this PRD's own settings" where the place is its Models tab (`settingsPlace` in `view/src/lib/models.ts`).
- **AC-GUIDE-01:**
  - `docs/kiln-command-line-and-bot-control.md`: "Starting over" leaves out **Continue the requirements**, and "Choosing models" says only the Audits row gives up a choice made in the plan, though Preflight and Final pull request do too. README's sentence on the same has the same fault.
  - `README.md` says **All work** is at the top of every page of the run, but the session page has **Back to the run** and Model defaults has its own way back.

## Phase dependencies
2 (models, settings and defaults); 3 (the accounts); 6 (the guides); 8 (the plan's rows and the accounts); 13 (the same rows, questions and accounts); 17 (the same rows, defaults and accounts); 19 (a run that finishes a second time); 20 (which requirements and audit rows are still planned, and early-merge stops on the Settings tab)
