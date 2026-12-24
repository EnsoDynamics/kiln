# Phase 6: Complete showing only what is running, and held instructions

**Closed:** 2026-12-23

**Added by delivery audit:** 2026-12-23, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `02428124`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Showing Working Only While It Is" (One predicate; The process watch; A Kiln that is started again), "Held Instructions" (Settling; What is held; Stop waiting and check the run), "Interfaces" (HTTP; Snapshot; Command line)
**Model tier:** demanding — AC-HOLD-04 requires a launch settled at restart to count once and never be carried out again by itself (repeated work; a second session in the same worktree damages the work there and running it again doesn't put right)

## Summary
Every row, card and status line stops saying a step is working when nothing is running for it, a restarted Kiln settles the launches and sessions it still skips, and a held instruction is named everywhere, never hides a live session from Exit, and starts nothing once the person stops waiting for it.

## Acceptance criteria covered
AC-LIVE-01 (completes it; owned by phase 2), AC-LIVE-02 (completes it; owned by phase 2), AC-HOLD-02 (completes it; owned by phase 3), AC-HOLD-03 (completes it; owned by phase 3), AC-HOLD-04 (completes it; owned by phase 2)

## What the audit found missing
- **AC-LIVE-01 and AC-LIVE-02, steps shown as working with nothing running:** these take "working" from the saved record, a default, or a session Kiln has kept as current after it ended. Search: `grep -n '"implementing"\|"running"' src/engine/snapshot.ts`, and the readers of `phaseState` and `headerPhaseState` in `src/engine/engine.ts`. Failing sites:
  - `requirementsView`: a requirements stage reads Running, with a spinner and an advancing time, at the restart review, after a restart with an instruction still held, and under a billing hold. `kiln status` prints it as running too (`progressRows` in `src/control/waiver-facts.ts`).
  - `activityViews` (audits and batches of test fixes): after a restart with an instruction still held, under a billing hold, and when **After the current step** holds an audit before its session starts (`drive` in `src/engine/engine.ts`).
  - `preflightRow`: after a restart with an instruction still held.
  - `mergeState` and `planPushState`: after a restart with an instruction still held, and when an exit after the current step holds them (`driveAfterDelivery` in `src/engine/engine.ts`).
  - `underWay`, and through it the phase rows, the final delivery row and `currentView`: when a session ends in the same Kiln while an instruction is held, because `settleEndedSession` in `src/engine/engine.ts` returns at `commands.blocked` and keeps `current`. After a failed journal write the same return leaves the header, the home screen and `kiln status` saying working as well, with nothing naming the fault.
  - `phaseState` in `src/engine/engine.ts`: a phase beside others whose next automatic launch is held by Pause now or an exit reads as working.

  Done when no site the search returns says a step is working unless that activity's lane is starting a session or its process was confirmed at the last look, Kiln's own checks aside.
- **AC-LIVE-02, a held session that is gone at restart:** `checkSavedSessions` in `src/engine/engine.ts` skips every activity with a hold, and `reconcileTakeoverOnce` releases the hold without saving that the session ended, so `kiln status` history gives it no end (Claude Code and Antigravity CLI). The design leaves that attempt to the hold's own recovery ("A Kiln that is started again"), which has to record it.
- **AC-HOLD-04, a launch made from a hold:** the same line skips a Resume, reply or carry-on launched from the hold and cut off after its run was saved and before its prompt was confirmed. That attempt isn't the one the hold owns, nothing settles it, and its instruction stays held.
- **AC-HOLD-02, a run started from the home screen:** with a step working behind a held instruction, `runWords` in `src/engine/run-words.ts` gives Needs you, so the status line isn't `working` and `runActivity` in `src/home/scan.ts` counts nothing under way. **Exit Kiln** (`homeExit` and `interruptedRun` in `src/home/home.ts`) then says nothing would be interrupted, refuses **After the current step**, and a plain exit cuts the live session off. The run's `/api/control/v1/home` answer already carries `workingBehindWait`, which the home discards.
- **AC-HOLD-03, the run's folder missing:** `folderMissingStatus` in `src/control/projection.ts` leaves out `held_instruction` and lists `stop-waiting` as unavailable, in JSON and text, though the page shows the card and Kiln accepts the command.
- **AC-HOLD-03, refusals that don't name the instruction:** Search: `grep -rn "commands\.blocked\|commands\.busy\|heldBack" src`. Failing sites, all in `src/engine/engine.ts`: `mergeControl` (the reason under **Merge** on the finished page and in `kiln status`), `submitPreparation` (`kiln preparation result`) and `chooseContinuationStart` (`POST /api/control/v1/continuation/start-from`). Done when no site the search returns fails.
- **AC-HOLD-03, sessions started after Stop waiting:** **Stop waiting and check the run** starts no session, but these do, in `src/engine/engine.ts`: `autoMergeWhenDone` opens a merge on a finished run with Auto merge on; `acceptAfterPush` accepts a plan push read after **Done** and the builds follow; `drive` runs `prepareContinuation` before it looks at the restart review. The design clears the review barrier for `complete` and `plan_push_accepting` ("Stop waiting and check the run", step 3) and needs correcting to match the criterion.

## Phase dependencies
2 (the one predicate, the process watch and the startup checks); 3 (the held-instruction card, Exit and Stop waiting); 5 (a series that waits for its earlier process to go, which these rows must show correctly)
