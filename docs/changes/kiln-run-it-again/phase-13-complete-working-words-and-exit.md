# Phase 13: Complete the words for what is running

**Closed:** 2026-12-24
**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `7fe84e66`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Showing Working Only While It Is" (One predicate; A Kiln that is started again), "Held Instructions" (What is held)
**Model tier:** standard

## Summary
The home screen, `kiln status` and the exit and pause messages stop saying a step is running when nothing is, or when Kiln can't tell. The run's own exit page says what the run is in the middle of while an instruction is held.

## Acceptance criteria covered
AC-LIVE-01 (completes it; owned by phase 2), AC-LIVE-02 (completes it; owned by phase 2), AC-HOLD-02 (completes it; owned by phase 3)

## What the audit found missing
Found and confirmed by reading the code; none was reproduced by running it.

- **AC-LIVE-01, a home page whose Kiln has gone quiet:** `view/src/screens/Home.svelte` sets `connected` to false only in `source.onerror`. When the home's process hangs or is suspended, the connection stays open and the list and the home's exit page keep their spinner, words and running time. The run page's `Connection` in `view/src/lib/connection.svelte.ts` stops them after 15 seconds without a heartbeat; the home sends heartbeats but has no such check.
- **AC-LIVE-01, words left on a run page that has lost its Kiln:**
  - `ExitWaitingBanner.svelte` and `RunExit.svelte` still name the step under way (`runWaitingText`, `HOME_EXITING_TEXT`), using `connected` only for the button.
  - `PausePanel.svelte` still says "Running now" above the command a pause waits for, on a phase's page.
  - `RequirementsFeedback.svelte` (`help`) still says the session running now reads the feedback.
- **AC-LIVE-01, `kiln status` with In parallel chosen and one phase in progress:** `headerView` in `src/engine/snapshot.ts` gives the header no `state` for a single phase, so `headerLine` in `src/engine/run-words.ts` falls back to `runWords`, which says "Implementing phase N" from `feature.state`. The `Run:` line, and `header.label` in the JSON, are then wrong in two cases:
  - No Kiln is running: `offlineView` in `src/control/offline-view.ts` corrects the header only when `inProgress` is there, which `phasesInProgress` leaves out below two phases. The "alone" case in `offline-view.test.ts` uses a snapshot the builder never makes.
  - An exit holds back that phase's next launch.
- **AC-LIVE-02, a session Kiln can't confirm is called running:** `folderBusy` in `src/engine/engine.ts` reads `processRunning`, which stays true while the process is unconfirmed, so the Folder missing page says "A session started by an earlier Kiln is still running (process N)" from the saved record alone. Start stays unavailable; only the words are wrong. `resetControl` handles the same case correctly. The same reading gives the reasons in `launchBusy`, `auditAgainBlocked` and `markCompleteOffer`.
- **AC-HOLD-02, the run's own exit page while an instruction is held:** `src/server/local-server.ts` takes what the run is doing from `line.doing` alone, in `snapshot` and in `doingProbe`. While an instruction is held and a step goes on, that is only in `line.going_on`. So the exit page says "Working" with no step and no time, the waiting banner names no step, and the page after Exit now doesn't say where the run was interrupted (AC-EXIT-07 and AC-EXIT-08 in Kiln Home Status and Navigation). The home screen's exit already reads `going_on`.

## Phase dependencies
2 (the one predicate and the process watch); 3 (Exit beside a held instruction); 9 (the pages that lost their Kiln, which this finishes)
