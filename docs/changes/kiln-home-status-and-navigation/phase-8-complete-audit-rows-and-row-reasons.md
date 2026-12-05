# Phase 8: Complete the audit rows' choices and say each row's reason once

**Closed:** 2026-12-04

**Added by delivery audit:** 2026-12-04, after every planned phase and completion phases 5 and 6 closed. It builds what phases 4 and 6 left out of the criteria below.
**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Billing Cards"; "Interfaces" (`model.choices[]`)
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** standard

## Summary
The Audits row before Start, and the planned Test audit row during a run, say where each choice stands for the test audit as well as the delivery audit, so a choice the test audit would skip is never shown as used. A row that lists its choices states a skipped choice's reason once, whatever the fallback policy.

## Acceptance criteria covered
AC-BILL-05 (completes it; owned by phase 4), AC-BILL-06 (completes it; owned by phase 4)

## What the audit found missing
- **AC-BILL-05:** the Audits row shows only the delivery audit's standings. `src/engine/engine.ts` `choicesOf(PLANNED_AUDITS_KEY)` takes the first matching row of `unfinishedActivityKeys()`, "the delivery audit", so `rowAuditKind` gives `delivery_audit` and `fallbackReadyProblem` never checks `auditSkills.test_audit`. A choice whose agent lacks exactly one test-audit skill reads Used or Alternative on `view/src/components/ModelsBlock.svelte`'s Audits line (`src/engine/snapshot.ts` `auditsChoice`), and on the planned Test audit row during a run (`snapshot.ts`, the planned audit rows built from `activityModel(PLANNED_AUDITS_KEY)`), though the test audit would skip it with "Enable exactly one test-audit skill for …".
- **AC-BILL-05, AC-BILL-06:** outside the fallback-for-everything policy, a row that lists its choices states the first choice's reason about its model twice, for example "Cursor no longer offers X on this account": `src/engine/activity-models.ts` `modelView` puts it in `model.problem`, `src/engine/engine.ts` `standings` gives the same text as that choice's Skipped reason (`fallbackReadyProblem` returns `fallback.problem`), `activityModel` drops `view.problem` only in the fallback-for-everything branch, and `view/src/components/RowModel.svelte` renders `model.problem` beside the choices.

## Phase dependencies
4 (the billing cards and each row's choices); 6 (the Audits row's choices).
