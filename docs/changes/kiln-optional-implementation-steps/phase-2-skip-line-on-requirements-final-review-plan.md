# Phase 2: Show what each phase will skip in the requirements final review's phase plan

**Closed:** 2026-12-07

**Added by delivery audit:** 2026-12-07, after every planned phase closed. It builds what earlier phases left out of the criterion below.
**Parent PRD:** docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md
**Technical design:** docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-technical-design.md — relevant sections: "Showing a Skipped Step", "The plan row"
**Model tier:** mechanical

## Summary
Give each phase row in the Phase plan on the requirements final review (the screen with **Start the build**) the same line the other plan views show when optional steps are off, such as "Will skip test hardening and the refactor pass".

## Acceptance criteria covered
AC-SHOW-03 (completes it; owned by phase 1)

## What the audit found missing
- **AC-SHOW-03:** the requirements final review's Phase plan (`view/src/screens/Requirements.svelte`, the `{#each phaseRows as phase}` list in the `final` branch) draws each row's circle, title, tier, file and model, but never `rowSkipsLine(phase.skips)`. Steps can already be off by then, because `SettingsPanel` shows the steps section during the requirements stages and `kiln settings` can turn them off. The data already reaches the rows: `phaseViews` in `src/engine/snapshot.ts` sets `skips` from `engine.rowSkips`. `PhasePlan.svelte` and the `phase` snippet in `DocumentsFound.svelte` show the pattern this phase follows.

## Phase dependencies
1 (the optional steps and the plan row's skip line)
