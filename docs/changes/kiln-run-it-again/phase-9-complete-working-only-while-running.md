# Phase 9: Complete showing a step as working only while it runs

**Closed:** 2026-12-24
**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `f8c527fa`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Showing Working Only While It Is" (One predicate; The process watch)
**Model tier:** standard

## Summary
The remaining spinners, working words and running times stop when nothing is running, when Kiln can't confirm the session, and when an open page has lost its Kiln.

## Acceptance criteria covered
AC-LIVE-01 (completes it; owned by phase 2), AC-LIVE-02 (completes it; owned by phase 2)

## What the audit found missing
- **AC-LIVE-01 and AC-LIVE-02, the preparation notice:** `view/src/App.svelte` shows a spinning notice ("Preparing prerequisites", "Implementing additional work") from the saved `record.preparation.stage` (`preparationStatus` in `src/engine/engine.ts`). It spins at a stop, a wait or a pause, after a restart and on a disconnected page.
- **AC-LIVE-01, Pause now after the session's process has ended:** until the hold is released, `rowState` in `view/src/lib/progress.ts` gives the row its running state, the **Pausing** pills in `StateHeader.svelte` and `PhaseDetail.svelte` spin, and `runLine` in `src/control/run-line.ts` keeps counting time and calls the run working, so the home screen lists it under **Working now**. The words "Pausing {activity}" stay (AC-PAUSE-03 in Kiln Pause Now). "The Pause Now State" in `kiln-pause-now-technical-design.md` (its phase plan row) and "A run paused by Pause now" in `kiln-home-status-and-navigation-technical-design.md` need pointers to this change.
- **AC-LIVE-01, Pause now while Kiln can't confirm the session:** `pauseNowView` in `src/engine/engine.ts` reads `processRunning` rather than the confirmed process, so the pause panel says a command is "Running now" beside **Checking session**, and `runPauseView` says the phase "stops after the command it is running".
- **AC-LIVE-01, a page that has lost its Kiln.** Search the view for what draws a spinner, a working word or a running time: `grep -rnE "spin|elapsed\(|stopLine|\bnow\b" view/src --include='*.svelte' --include='*.ts'`. Failing sites:
  - `rowLook` in `view/src/lib/requirements.ts` (drawn by `RequirementsPlan.svelte`): a requirements stage keeps spinning **Running**.
  - `CurrentPhase.svelte`: "running {skill}" under **Last seen**.
  - `headerStateToday` in `view/src/lib/progress.ts`, the `complete` case, and `Complete.svelte`, which passes the live `now`: **Merging**, **Pushing the plan** and **Checking for new phases** keep spinning and the row's time keeps counting.
  - `Home.svelte`: the list's spinner, words, time (`atItFor` in `view/src/lib/home.ts`), lead line and track.
  - `RunExit.svelte` and the home screen's exit page in `Home.svelte`: the time in `stopLine` keeps counting.

  Done when no site the search returns shows a step as working, or its time running, on a page that has lost its Kiln.
- **AC-LIVE-01, words that outlast the session:**
  - `skillVerb` in `view/src/lib/requirements.ts` says "Running" beside a stage that needs the person or waits.
  - `mergeRow` and `pushRowFor` in `src/engine/snapshot.ts` say "merging…" and "pushing…" while stopped, waiting or interrupted.
  - The delivery activity line in `CurrentPhase.svelte` (`observedDeliveryActivity` in `src/engine/snapshot.ts`) says "Implementing" or "Merging" while Kiln can't confirm the session, or the page has lost its Kiln.
  - `RunPausePanel.svelte` says "Current work continues." with nothing running.
- **AC-LIVE-01, `kiln status` and the terminal:**
  - `statusProjection` and `parallelFacts` in `src/control/projection.ts` say "Current work continues." and "The new session is starting." without checking that anything is.
  - `readHistory` in `src/control/history.ts` calls a session "running" from the raw `processRunning` its callers pass (`statusProjection`, `handoffProjection` and the logs route in `src/control/server.ts`) when Kiln can't confirm it. That session still counts as occupied for a handoff.
  - `homeScreensLead` in `src/home/home-screens.ts` prints "working" for a run waiting for usage or one Kiln can't check.

## Phase dependencies
2 (the one predicate and the process watch); 6 (the rows it already corrected)
