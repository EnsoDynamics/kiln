# Phase 11: Name and start only the step that will run

**Closed:** 2026-12-10

**Added by delivery audit:** 2026-12-09, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Reading the method and the repository](kiln-home-next-step-technical-design.md#reading-the-method-and-the-repository) · [Phase membership and audit decisions](kiln-home-next-step-technical-design.md#phase-membership-and-audit-decisions) · [The home list contract](kiln-home-next-step-technical-design.md#the-home-list-contract)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

A line names as next only a step the work's records say will run: not a phase someone built by hand while the run was stopped, not an audit turned off, not a stage the work has already gone past, and not a following step Kiln can't know without the method's plan. A run's recorded step gives way to Unknown when nothing ties it to the history Kiln reads, the evidence is read from the copy the line reads, and a run never starts a cancelled phase, even when its plan has a waived problem.

## Acceptance criteria covered

AC-NEXT-03 (completes it; owned by phase 4), AC-NEXT-07 (completes it; owned by phase 4), AC-PATH-05 (completes it; owned by phase 5), AC-READ-01 (completes it; owned by phase 1)

## What the audit found missing

- **AC-NEXT-03:** a paused, held or not-started run during its build names a phase someone closed by hand while it was stopped. The `probe?.line` branch of `scanRepository` (`src/home/scan.ts`) sends a build-stage run to `liveNext`, which names `line.following` from the run's recorded plan (`runSteps` in `src/engine/run-words.ts`, over `record.plan`) and matches the leaf by id without checking `leaf.closed`, though the scan's `leaves` show it closed. `liveAt` highlights the same closed phase. On resume the engine skips a closed leaf (`nextExecutionLeaf`).
- **AC-NEXT-03:** a run that has pushed no stage counts as covering every tip. `reportCovers` (`src/home/scan.ts`) returns true when no stage has a `pushedSha`, so where the history can't be read (a shallow clone, a failed read) or the plan has no bindings, `requirementsNext` keeps the run's recorded step over work committed by hand since, instead of Unknown.
- **AC-NEXT-03:** a worktree line reads markers and artifact freshness from the committed tip, not the copy it reads. `evidenceAt` (`src/home/scan.ts`) takes the file list from the worktree (`names`) but each file's content from `showAt` at the branch tip, and `showAt` turns a missing file into `""`, so an uncommitted PRD marker or artifact reads as absent or stale rather than as it is in the worktree.
- **AC-NEXT-07:** a working requirements stage in a run with no plan names Build as the step that follows. With the plan unavailable, `requirementsView` (`src/engine/snapshot.ts`) adds no row after the active stage, whose key is `skill#n`, not `kiln:next`, so `runSteps` (`src/engine/run-words.ts`) finds `certain` true and returns `{ title: "Build", skill: "implement-from-requirements" }` as `following`, which `liveNext` shows as "then implement-from-requirements".
- **AC-PATH-05:** a live run's line names an audit turned off as next. `withPlannedRows` (`src/engine/snapshot.ts`) keeps a turned-off audit as a `planned` row with `skippedByLimit`, and `runSteps` takes `following` from the first row not done without excluding it, so `liveNext` reads "Next session runs delivery-audit".
- **AC-PATH-05:** a hand-run route to a stage behind the furthest one done is named next while the track draws that stage Skipped. `handRunStage` (`src/home/next-step.ts`) returns a route's target stage whenever it isn't shown done, without checking it against `furthest`, as the under-way check below it already does. Example: a leftover refinement state file beside a technical design leads "Next session runs autonomous-prd-refinement".
- **AC-READ-01:** a run can start a cancelled phase when its plan has a waived structural problem and every readable phase is cancelled. `orderSource` (`src/engine/engine.ts`) falls back to `record.plan` when `readPhasePlan(files).phases` is empty, and that recorded plan can still list a phase cancelled since. `nextExecutionLeaf` then selects it, and `cancelledInPlan` can't stop it because `readPlanAt` fails. The fallback should leave out phases the readable structure (`structureOf`) marks cancelled.

## Phase dependencies

6 (`cancelledInPlan` and the relaunch checks), 7 (`runSteps` and `liveNext`), 8 (`handRunStage`, `reportCovers` and the evidence read)
