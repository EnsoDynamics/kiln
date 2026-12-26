# Phase 2: Every model and setting in one place, and the person's own defaults

**Closed:** 2026-12-23
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "Settings", "The Person's Defaults", "Models"; in "The Plan", what a row runs on; in "Data Models", `ownSettings`, `settingsChangedHere`, `modelRowsOver`, `settings-defaults.json`, `model-settings.json` and Migration; in "Interfaces", `POST /api/settings` (except a start from source material), `POST /api/settings-defaults`, `POST /api/model-defaults`, and the snapshot's `settingsRows` and `modelsTab`
**Model tier:** demanding — AC-DEFAULTS-03 decides when a PRD stops keeping its own choices, by which rows can still change, which the person changed there and what can be saved (rules that interact; a wrong match deletes the PRD's own choices, and saving again doesn't bring them back)

## Summary
The Models tab holds every model a PRD uses and the Settings tab holds every setting, each in a row that says whether it can still change and why not. A choice is saved as it is made, for that PRD only, and a person can make most of a PRD's choices the defaults for new PRDs or go back to their defaults. A model can also be changed from its row in the plan, and how many phases run at once from a button over the run's cards.

## Acceptance criteria covered
AC-MODELS-01, AC-MODELS-02, AC-MODELS-03, AC-MODELS-04, AC-MODELS-05, AC-MODELS-06, AC-SETTINGS-01, AC-SETTINGS-02, AC-SETTINGS-03, AC-SETTINGS-04, AC-DEFAULTS-01, AC-DEFAULTS-02, AC-DEFAULTS-03, AC-DEFAULTS-04, AC-PLAN-02, AC-PARALLEL-01, AC-SAME-02 (also applies to this phase's work), AC-SAME-03 (also applies to this phase's work), AC-KEEP-01 (also applies to this phase's work)

## Out of scope for this phase
Offering every choice before a start from source material, and the start card's summary of the choices (Phase 4). Saving settings as defaults, and going back to them, from a terminal (Phase 6).

## Phase dependencies
1 (the tabs on the start and run pages, and the plan's rows)

## Phase-specific notes
- From AC-KEEP-01's table, this phase places what stands on the Models tab, the Settings tab and in a stage's model editor, and the models table on the Folder missing page.

## What Phase 1 hands this phase
- The Models tab is `view/src/components/ModelsTab.svelte`, which still holds the earlier models card, and the Settings tab of a finished run is `FinishedSettings.svelte`. This phase replaces what both hold; the tabs themselves and their addresses stay.
- A row of the plan (`view/src/components/PlanRow.svelte`) still shows its model with the earlier control, in the place that control had. Where the model stands in the row, as the mockups of the plan draw it, is AC-PLAN-02's.
- The plan, the bar and the header are worked out in `src/engine/run-view.ts` from the snapshot and the facts of `src/engine/run-facts.ts`, and `src/test-support/run-states.ts` builds a PRD in any state for the unit, screen and browser tests.
