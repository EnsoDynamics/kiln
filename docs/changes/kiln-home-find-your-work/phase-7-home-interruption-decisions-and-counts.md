# Phase 7: Keep Home interruption decisions and counts current

**Closed:** 2026-12-16

**Added by delivery audit:** 2026-12-16, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md) — relevant sections "Where Kiln Is Running", "Ctrl+C" and "Interfaces"
**Phase plan:** [Execution order](kiln-home-find-your-work-phase-plan.md)
**Model tier:** standard

## Summary

Make a Ctrl+C confirmation reflect the runs it would interrupt, and keep the terminal title and both status formats current when Git refreshes fail.

## Acceptance criteria covered

AC-WHERE-02 (completes it; owned by phase 2), AC-WHERE-03 (completes it; owned by phase 2), AC-STOP-01 (completes it; owned by phase 2)

## What the audit found missing

- **AC-WHERE-02** In `src/home/home.ts`, `ensureKiln` removes an exited child and asks for a rescan, but `scanOne` can reject without publishing changed ownership and `rescan` can advance the fingerprint anyway. `refreshTitle` keeps counting that dead child. Likewise, a failed targeted rescan can leave the title unchanged after `wouldInterrupt` has fresh evidence that an owned child started or stopped working. A valid controller error that `probeRun` misclassifies as idle also leaves an unreadable child out of the count.
- **AC-WHERE-03** Unscoped `kiln status` gets `exit.stops` from `runHome`'s `GET /api/home/list` through `homeScreen` in `src/home/home-screens.ts`. Both text and JSON therefore report the same stale or incomplete interruption set after the failed refresh or unreadable owned-controller response described above.
- **AC-STOP-01** On terminal SIGINT, `runHome.wouldInterrupt` in `src/home/home.ts` captures controller state before waiting for the repository refresh. `interrupt` only repeats the check for newly spawned children. An existing child can start work during that wait and be stopped without being named, on either the no-interruption path or a confirming press. Separately, `probeRun` in `src/control/client.ts` accepts the authenticated error envelope emitted by the status route in `src/control/server.ts` when status assembly throws. With no usable state or line, it classifies the child as waiting for the person, so both the terminal question and exit list omit a run whose state cannot be read.

## Phase dependencies

4 (Home's terminal and stop paths) and 5 (both status formats).
