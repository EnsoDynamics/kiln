# Phase 6: Keep cancelled phases out of every relaunch and count

**Closed:** 2026-12-09

**Added by delivery audit:** 2026-12-09, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Phase membership and audit decisions](kiln-home-next-step-technical-design.md#phase-membership-and-audit-decisions)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

A run never starts, resumes or prepares a phase that was cancelled after it stopped, waited or was interrupted, and every count of a plan's phases leaves cancelled phases out.

## Acceptance criteria covered

AC-READ-01 (completes it; owned by phase 1)

## What the audit found missing

- **AC-READ-01, relaunch paths.** Search: in `src/engine/engine.ts`, every path that sets `requestedLaunch`, `requestedResume` or `pendingResume`, or dispatches a prepared turn, traced to the session it starts. Only `recoverPhase` and `recheckStop` check `cancelledInPlan` today. These sites fail:
  - Start again: `startAgain` / `startAgainControl` set `requestedLaunch`, then `drive` calls `launchAtStop` and `launchSession` with no check.
  - A usage-limit wait ending, or Resume now: `resumeWait` → `recheckWait`. The done check fails with "Phase X is no longer in the plan", which sets `requestedResume`, and `resumeSession` resumes it, or `launchFresh` starts it fresh for an activity not yet started.
  - An interrupted session, found at restart (`decideUnderway`), after sleep (`settleSession`) or behind a preflight (`resumeAfterPreflight`): `checkInterrupted` returns "resume", which sets `pendingResume`, then `resumeSession`.
  - Prerequisite preparation: `advancePreparation`, and the `preparingTurn` branch of `launchAtStop`, dispatch the prepared phase's implementation turn without checking that the phase is still in the plan.

  Done when no site the search returns fails.
- **AC-READ-01, counts shown.** Search: every count of phase documents or phases a page or the terminal shows (`phaseDocCount`, `leafCount`, `documentsStand`). These sites fail:
  - `runStartChecks` in `src/start-checks.ts` sets `phaseDocCount: phaseFileNames.length`, and the documents preview in `src/engine/snapshot.ts` sets `names.filter(isPhaseFileName).length`. Both count cancelled documents, shown as "N phase docs" on `view/src/screens/DocumentsFound.svelte` and in the terminal's first line (`formatDocumentsFound` in `src/terminal-output.ts`).
  - `documentsStand` in `src/requirements/branches.ts` counts every phase file ("Phase plan of N written"). The home screen uses it when no eligible leaf reads, as for a plan with every phase cancelled (`stand` and the `requirementsNext` fallback in `src/home/scan.ts`).

  Done when no site the search returns fails.

## Phase dependencies

1 (`readPhasePlan`'s eligible phases and `cancelledInPlan`)
