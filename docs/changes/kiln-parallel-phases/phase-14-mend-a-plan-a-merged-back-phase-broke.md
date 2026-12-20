# Phase 14: Let Check again clear a plan stop once the plan is mended, after a phase merged back at the broken commit

**Closed:** 2026-12-20
**Added by test audit:** 2026-12-19, after every planned phase closed. It builds what earlier phases left out of the criterion below.
**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "The Schedule" (What holds the run, The run's stop), "The Plan Reader" (One read at a time), "Merging Back and the Done Check" (The check)
**Model tier:** demanding — the fix sits where the plan read at a commit meets the completed-scope evidence every run relies on; a wrong change lets a completed phase's scope go unchecked or stops every later read

## Summary
When a parallel phase merges back work that leaves the plan unreadable, the run stops as AC-STOP-01 says, but mending the phase documents on the feature branch and pressing Check again never clears the stop. Make the person's fix and Check again resolve it, as they do for a plan a person broke while no phase was merging back.

## Acceptance criteria covered
AC-STOP-01 (completes it; owned by phase 4)

## What the audit found missing
- **AC-STOP-01, a stop of the whole run for a broken plan, resolved by the person:** in a run with In parallel chosen and phases 1 to 4 all "None", phase 1's session merges back a `phase-4-part.md` whose Phase dependencies section names phase 9, which has no document. Phase 1's done check passes (its own-workspace done check takes `{ ok: true }` for the plan, `src/engine/engine.ts` near `const reconciled: PlanRead = … place.own ? { ok: true }`), so phase 1 is done with that commit as its completion revision. The next read records the run's stop "phase-4-part.md depends on phase 9, which has no phase document.", correctly. The person then commits a fixed `phase-4-part.md` and pushes it to origin's feature branch (the test confirmed origin holds it), and Check again rechecks: `recheckRunStop` → `readPlan` → `readPlanNow` still fails with the same problem, because proving phase 1's completed scope re-reads the plan at phase 1's completion revision (`observeGitPlan(…, revision)` for a done phase with no retained `scopeRepositories`), and `planSourceFromDocuments` (`src/engine/plan-reconciliation.ts`) refuses that whole plan for the start problem in another phase's document. No retained baseline ever records phase 1's scope, so every later read fails the same way and only a waiver can move the run. Seen in a test written for this audit (the "a plan that stops reading while a phase runs" case of `src/engine/parallel-stops-and-restarts.integration.test.ts`, extended past the stop with the fix pushed and `check-again` submitted): `Timed out waiting` for phases 3 and 4 to finish, with `engine.record.phases.run.stop` still failing its Phase plan reads row after the recheck. Done when that sequence ends with Check again clearing the run's stop, phases 3 and 4 starting and finishing, and phase 1's completed scope still checked.

## Phase dependencies
4 (the run's stop and its recheck); 11 (a terminal recheck of the run's stop)
