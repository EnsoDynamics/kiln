# Phase 9: Have the home screen, the terminal and kiln status say what the run's header says

**Closed:** 2026-12-18
**Added by delivery audit:** 2026-12-17, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "The Run's Page", "Phases in Progress", "Pausing" (The run), "Interfaces" (Snapshot; Command line)
**Model tier:** standard

## Summary
Make the home screen's run line and the terminal's summary line read as the run's header in every state, rank a phase the run's Pause now waits for as Pausing, and have `kiln status` report each phase in progress as today's report for one phase, with every `--phase` naming the phase Kiln acts on.

## Acceptance criteria covered
AC-PAGE-03 (completes it; owned by phase 7), AC-CLI-01 (completes it; owned by phase 7)

## What the audit found missing
- **AC-PAGE-03, interrupted on the home screen:** with several phases in the restart review the header reads Interrupted, but `src/control/run-line.ts` `runLine` sets neither `working` nor `paused` for the `interrupted` kind and `src/home/scan.ts` `facts()` has no interrupted branch, so the home line reads "Not running".
- **AC-PAGE-03, waiting on the home screen:** when Waiting for usage is the header's state, `src/home/scan.ts` `facts()` (the `usage_limit` branch, from `line.limit` set in `runLine`) reads "Waiting for <limit>" without the phases named and the In parallel additions the header has.
- **AC-PAGE-03, the terminal after a restart:** `src/kiln-command.ts` `underway()` prints `formatSummaryLine` (`src/underway-output.ts` `whereItStands`) after `engine.prepare()` but before `engine.decide()` sets each lane's `pendingResume`, so phases Kiln interrupted read as "implementing N phases", not Interrupted.
- **AC-PAGE-03, a phase the run's Pause now waits for:** `src/engine/engine.ts` `headerPhaseState` ranks Pausing only on a phase's own pause hold, so a phase in the run pause's `finishing` list (one whose agent can't be paused, as on Codex) ranks Running.
- **AC-CLI-01, each phase's report:** `src/control/projection.ts` `parallelFacts` builds each `phases_in_progress` entry with only part of today's one-phase report. Missing: the activity (agent, model, effort, started, latest observed activity), live control and pause status, unsent replies, the stop's resume command and fresh-session instructions, the recovery and Mark complete offers, `human_requests`, locate facts, and each check with its checked time.
- **AC-CLI-01, a phase that split itself:** `kiln status` invocations and `phase_required` name the judged part (`entry.phaseId`, `judgedId(key)` in `src/engine/engine.ts` and `src/control/server.ts` `withPhases`), but lanes are keyed by the launched key, and `laneOf`, `controlView` and `laneForInstruction` don't map a judged id to it, so `--phase 3a` acts on the run lane instead of that phase.

## Phase dependencies
8 (a pausing phase's state and each card's facts, which the header ranking and the status report read)
