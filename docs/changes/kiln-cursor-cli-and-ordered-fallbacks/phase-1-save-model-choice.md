# Phase 1: Choose and save a model

**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Choosing and saving a model"
**Model tier:** demanding — AC-CHOICE-03 requires a rejected or crashed save of both setting scopes to leave the previous choices intact (concurrent work; lost records)

**Cursor CLI account:** Use the PRD’s [Cursor CLI authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization) and its remaining balance. The parent model qualification passed. On-demand usage was disabled and no incremental charge was observed.

**Qualification decision (2026-11-29 UTC):** Doug accepted native subagent model selection and hand-back after explicit Resume with known-owner checks. Phase 1 is ready to implement in Kiln. The two tested parent presets qualify for settings work. See CONTROL-002 in the assumptions register.

## Summary
A person can choose one named Cursor model for the whole piece of work, or a first choice and up to two fallbacks for each group of activities, and can override a single activity. Kiln saves that for every project on the computer or only the current one, and says what to fix when Cursor or a saved model cannot be used.

## Acceptance criteria covered
AC-MODEL-01, AC-MODEL-05, AC-MODEL-07, AC-CHOICE-01, AC-CHOICE-02, AC-CHOICE-03, AC-CHOICE-04

## Out of scope for this phase
Who pays, and permission to spend (Phase 2). Which saved choice starts an activity, and explaining a launch refusal or fallback selection (Phase 3). Cursor carrying a build, including on a Cursor-only installation (Phase 4). Sending an instruction, pausing, and handing the terminal back (Phase 5). The published record of a real run (Phase 6).

## Phase dependencies
None.
