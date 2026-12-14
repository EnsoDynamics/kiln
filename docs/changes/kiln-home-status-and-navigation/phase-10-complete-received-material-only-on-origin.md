# Phase 10: Say to pull for received material only on origin

**Closed:** 2026-12-04

**Added by delivery audit:** 2026-12-04, after every planned phase and completion phases 7 to 9 closed. It builds what phases 2 and 7 left out of the criterion below.
**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Fetching Origin"; "The Home List" ("What a line says")
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** standard

## Summary
Source material brought in under `received/` that only origin's copy of the shared branch holds, with no intake record yet, is listed under Not ready yet with a sentence that says to bring the local shared branch up to date, as every other line for source material the local shared branch lacks already does.

## Acceptance criteria covered
AC-FETCH-03 (completes it; owned by phase 2)

## What the audit found missing
- **AC-FETCH-03:** `src/home/scan.ts` `scanRepository`, the `received && !found.local.includes(intake)` branch (the `sentence` built before its `addSource("notReady", …)`): when `received/` is committed only on origin's copy of the shared branch (`found.remote` holds it, `found.local` doesn't, and the folder isn't on disk) and no intake record exists anywhere, the line is under Not ready yet and marked On origin only, but its sentence falls to "Material brought in under received/, and its intake record isn't written yet. When it is, this moves up." and never says to bring the local shared branch up to date. Its siblings in the same function (a brief or intake only on origin's shared copy, an intake record only there, an initiative list or planned rows only there) all say it. The "Bins" case in `src/home/scan-line-marks-stops.integration.test.ts` ("marks received/ with no intake record by where it actually is") reaches this line and asserts only its marks.

## Phase dependencies
2 (fetching origin and its marks); 7 (the received/ marks this sentence sits beside).
