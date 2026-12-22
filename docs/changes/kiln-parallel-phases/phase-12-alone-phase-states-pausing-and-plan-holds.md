# Phase 12: Show the phase in the PRD's worktree as it stands, read Pausing until a pause is released, and finish the plan rows' holds and Running now

**Closed:** 2026-12-19

**Added by delivery audit:** 2026-12-19, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md
**Technical design:** docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md — relevant sections: "The Schedule" (What holds the run; Held back for an account), "Phases in Progress", "Pausing", "The Run's Page", "Interfaces" (Snapshot)
**Model tier:** standard

## Summary
Read the phase that works in the PRD's worktree (one that runs alone, or one started under One at a time) by its own state: Interrupted after a restart, and its own Needs you or Paused view while the run's stop stands. Keep a phase paused by Pause now at Pausing until its pause is released, as today. Have the plan rows give the account wait ahead of a phase that runs alone and say what holds them while recovery after Resume Kiln holds the run, and have the home screen's Running now name only the phases being implemented.

## Acceptance criteria covered
AC-PAGE-01 (completes it; owned by phase 7), AC-PAGE-03 (completes it; owned by phase 7), AC-PAGE-04 (completes it; owned by phase 7), AC-STOP-02 (completes it; owned by phase 5)

## What the audit found missing
- **AC-PAGE-04 (and the same state on AC-PAGE-01's card and AC-PAGE-03's header):** `src/engine/engine.ts` `phaseState` and `leftUnfinished` read only `this.phaseLanes`. The phase in the PRD's worktree (`aloneInProgress`) keeps its pending resume on the run lane (`recoverActivity` sets `runLane.pendingResume` after a restart), so `phaseState` returns `working` and `headerPhaseState` `running`. After a restart a row waiting for it reads a bare "After phase N" instead of "After phase N, which is interrupted" (`snapshot.ts` `withScheduleLines` / `planWait`). Read that phase's interruption from the run lane.
- **AC-PAGE-01, the phase in the PRD's worktree while the run's stop stands:** `src/engine/snapshot.ts` `phasesInProgress` sets `stopped` from `engine.stoppedPhaseKey() === key`. In the run lane `stoppedPhaseKey` returns `RUN_KEY` first, so a phase there at Needs you or paused gets no `needsYou`: its card is a bare "Needs you · phase N" (or "Paused") with no steps, no embedded `NeedsYou` / `PausedHold` and no actions, and its own page in `view/src/App.svelte` falls to `PhaseDetail`. Decide `stopped` and its view by the phase's own key.
- **AC-PAGE-01, AC-PAGE-03 and AC-STOP-02, Pausing until the pause is released:** `src/engine/engine.ts` `headerPhaseState` returns `paused` once `facts.stop` exists. `reconcileTakeoverOnce` records that stop in its `finally` as soon as the agent's process has ended, while the release checks may still be pending (`hold.releasedAt` unset). Today's header reads Pausing until `releasedAt` (`view/src/lib/progress.ts` `headerStateToday`). So the header, the home line and the terminal say "Paused in phase N", and the card's `cardState` in `view/src/components/PhaseCards.svelte` reads "Paused · phase N", while today's page would still say Pausing. The run's Pause now reads the same state (`runPauseView`'s `paused`, AC-STOP-02), so the run's panel says the run is paused in that window too. Key the pausing state on the release, and keep that card a pausing card.
- **AC-PAGE-03, Running now on the home screen:** `src/engine/run-words.ts` `severalSteps` builds Running now's "Phases 3 and 4" from every entry in `snapshot.inProgress`, including phases at Needs you, paused, pausing or waiting, so the track (`src/home/track.ts`) outlines them too. It should name, and outline, only the phases being implemented.
- **AC-PAGE-04, row 2 ahead of row 4:** `src/engine/phase-schedule.ts` `schedulePhases` tests the `barrier` (`behind_runs_alone`) before the forecast and `atLimit`. A phase that can start whose forecast account is at its limit reads "After phase N, which runs alone" instead of "Waits for <agent> usage". Ask the account test first for a phase that would start in its own workspace. A phase that runs alone keeps today's launch (design, "Held back for an account").
- **AC-PAGE-04, row 2 while recovery holds the run:** after Resume Kiln, until each recovered phase is running, waiting, stopped or done, `schedulePass` starts nothing (`this.runHold || this.recovering`), but `scheduleView` passes only `this.runHold`. `runHold` drops `restart` once the review ends, so a phase that can start lands in `starts` with no line and can keep Next. Give the rows that hold (`scheduleView`, with words in `src/engine/parallel-view.ts` `HOLD_WORDS`).

## Phase dependencies
10 (each phase card's state and the plan rows' holds); 9 (the header and the home line)
